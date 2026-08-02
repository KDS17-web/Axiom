import {buildApp} from './app.js'; const app=buildApp(); app.listen({port:Number(process.env.API_PORT||8080),host:'0.0.0.0'}).catch(e=>{app.log.error(e);process.exit(1)});
