// chat.gateway.ts
import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets'
import { Logger } from '@nestjs/common'
import { Server, Socket } from 'socket.io'
import { JwtService } from '@nestjs/jwt'
import { config } from 'config'

// 挂载到 socket.data 上的登录用户信息
interface ChatUser {
  sub: string
  account?: string
  session?: string
  [key: string]: any
}

type ChatSocket = Socket & { data: Socket['data'] & { user?: ChatUser } }

@WebSocketGateway(8080, {
  // @WebSocketGateway({
  namespace: '/chat',
  cors: {
    origin: '*',
    credentials: true,
  },
  transports: ['websocket', 'polling'],
  pingTimeout: 20000, // 心跳超时时间（ms），超时未收到 pong 则断开
  pingInterval: 10000, // 心跳间隔（ms），服务端主动发 ping 的频率
  connectTimeout: 45000, // 客户端连接握手超时时间（ms）
  maxHttpBufferSize: 1e6, // 单条消息最大字节数（默认 1MB）
  // allowRequest: (request, callback) => {
  //   // 握手阶段的来源校验
  //   const allowed = process.env.CORS_ORIGIN ?? 'http://localhost:5173'
  //   callback(null, request.headers.origin === allowed)
  // },
})
export class ChatGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  constructor(private jwtService: JwtService) {}

  @WebSocketServer()
  server: Server // 注入底层 socket.io 服务器实例

  private logger: Logger = new Logger('ChatGateway')

  // 从握手中提取 token：优先 socket.io 的 auth 字段，其次 Authorization 头，最后 query 兜底
  private extractToken(client: Socket): string | undefined {
    const authToken = client.handshake.auth?.token
    if (typeof authToken === 'string' && authToken) return authToken.replace(/^Bearer\s+/i, '')

    const authHeader = client.handshake.headers.authorization
    if (typeof authHeader === 'string') {
      const [type, token] = authHeader.split(' ')
      if (type === 'Bearer' && token) return token
    }

    const queryToken = client.handshake.query?.token
    if (typeof queryToken === 'string' && queryToken) return queryToken.replace(/^Bearer\s+/i, '')
  }

  // 1. 网关初始化时注册命名空间中间件：在 buildConnection 之前完成鉴权，失败的连接不会建立
  afterInit(server: Server) {
    // Nest 在指定 namespace 时传入的其实是 Namespace 实例，它本身就有 use()
    server.use(async (socket, next) => {
      try {
        const token = this.extractToken(socket)
        if (!token) return next(new Error('Unauthorized'))

        const payload = await this.jwtService.verifyAsync(token, { secret: config.jwtSecret })
        if (!payload?.sub) return next(new Error('Unauthorized'))

        // 用户信息挂到 socket.data，后续消息处理可直接使用
        ;(socket.data as ChatSocket['data']).user = {
          ...payload,
          session: token.split('.').at(-1),
        }
        next()
      } catch {
        next(new Error('Unauthorized'))
      }
    })
    this.logger.log('WebSocket Gateway Initialized')
  }

  // 2. 客户端连接时触发：此时已经通过上面的鉴权
  handleConnection(client: ChatSocket) {
    // 客户端连接时若携带 clientId（handshake query），则加入对应房间，用于定向发送
    const clientId = client.handshake.query?.clientId
    if (clientId) {
      client.join(`client:${clientId}`)
      this.logger.log(`Client connected: ${client.id} (clientId: ${clientId}, user: ${client.data.user?.account || client.data.user?.sub})`)
    } else {
      this.logger.log(`Client connected: ${client.id}`)
    }
  }

  // 3. 客户端断开时触发
  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`)
  }

  // 4. 监听客户端发来的 'message' 事件
  // payload: { id, from, fromLabel, to: string[], type, content, time }
  @SubscribeMessage('message')
  handleMessage(@ConnectedSocket() client: ChatSocket, @MessageBody() payload: any): void {
    // 双层保险：即使连接被异常恢复，未鉴权的 socket 也不能发消息
    if (!client.data?.user) {
      this.logger.warn(`Rejected message from unauthenticated socket: ${client.id}`)
      return
    }
    this.logger.log(`Received message: ${JSON.stringify(payload).slice(0, 200)}`)
    const to = Array.isArray(payload?.to) ? payload.to.filter((e) => typeof e === 'string') : []
    if (to.length) {
      // 定向发送：只发给 to 中指定的客户端（房间名 client:<clientId>）
      to.forEach((id) => this.server.to(`client:${id}`).emit('message', payload))
    } else {
      // 未指定接收方时，广播给所有连接的客户端
      this.server.emit('message', payload)
    }
  }
}
