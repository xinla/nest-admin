import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
// import { UserInterceptor } from './common/interceptor/user.interceptor'
import { GlobalInterceptor } from './common/interceptor/GlobalInterceptor'
import * as csurf from 'csurf'
import { GlobalExceptionsFilter } from './common/filters/GlobalExceptionsFilter'
// import { HttpExceptionFilter } from './common/filters/httpException.filter'
import compression from 'compression'
import { config } from 'config'
import { IoAdapter } from '@nestjs/platform-socket.io'

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { abortOnError: false })
  // app.useGlobalInterceptors(new UserInterceptor())
  app.useGlobalInterceptors(new GlobalInterceptor())
  app.useGlobalFilters(new GlobalExceptionsFilter())
  // app.use(csurf())
  app.enableCors()
  app.setGlobalPrefix(config.apiBase.replace(/^\//g, ''))
  app.use(compression())

  // // 创建 Socket.IO 适配器
  // const ioAdapter = new IoAdapter(app)

  // // 使用 HTTP 端口同时服务 HTTP 和 WebSocket
  // app.useWebSocketAdapter(ioAdapter)

  await app.listen(3003)

  console.log(`
 _______                   __       _____       .___      .__
 \\      \\   ____   _______/  |_    /  _  \\    __| _/_____ |__| ____
 /   |   \\_/ __ \\ /  ___/\\   __\\  /  /_\\  \\  / __ |/     \\|  |/    \\
/    |    \\  ___/ \\___ \\  |  |   /    |    \\/ /_/ |  Y Y  \\  |   |  \\
\\____|__  /\\___  >____  > |__|   \\____|__  /\\____ |__|_|  /__|___|  /
        \\/     \\/     \\/                 \\/      \\/     \\/        \\/
`)
  console.log('localhost:3003 启动成功')
}
bootstrap()

// declare global {
//   interface Object {
//     assignOwn(obj): any
//   }
// }
// Object.prototype.assignOwn = (obj) => {
//   for (const key in obj) {
//     if (!Object.hasOwn(this, key)) {
//       delete obj[key]
//     }
//   }
//   Object.assign(this, obj)
// }
