#!/usr/bin/env node
/* Local HTTP preview with MP4 seeking. No dependencies. */
'use strict'
const fs=require('node:fs'),path=require('node:path'),http=require('node:http')
const mime={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',json:'application/json',
  glb:'model/gltf-binary',jpg:'image/jpeg',webp:'image/webp',png:'image/png',ttf:'font/ttf',
  mp4:'video/mp4',svg:'image/svg+xml',txt:'text/plain; charset=utf-8',woff2:'font/woff2'}
function preview(dir){
 const root=fs.realpathSync(dir)
 const route=(req,res)=>{
  try{
   if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return}
   const p=decodeURIComponent(new URL(req.url,'http://127.0.0.1/').pathname)
   if(!p.startsWith('/')||p.includes('\\')||p.includes(':'))throw Error()
   if(p==='/favicon.ico'){res.writeHead(204).end();return}
   const file=fs.realpathSync(path.resolve(root,'.'+p+(p.endsWith('/')?'index.html':'')))
   if(!file.startsWith(root+path.sep))throw Error()
   const stat=fs.statSync(file)
   if(!stat.isFile())throw Error()
   const n=stat.size,range=req.headers.range?.match(/^bytes=(\d*)-(\d*)$/)
   const headers={'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff',
    'Cache-Control':'no-store','Content-Type':mime[path.extname(file).slice(1)]||'application/octet-stream'}
   let start=0,end=n-1
   if(range){
    start=range[1]?Number(range[1]):Math.max(0,n-Number(range[2]))
    if(range[1]&&range[2])end=Math.min(end,Number(range[2]))
    if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+n}).end();return}
    headers['Content-Range']='bytes '+start+'-'+end+'/'+n
   }
   headers['Content-Length']=end-start+1
   res.writeHead(range?206:200,headers)
   if(req.method==='HEAD'||n===0){res.end();return}
   const stream=fs.createReadStream(file,{start,end})
   stream.on('error',()=>res.destroy())
   res.on('close',()=>stream.destroy())
   stream.pipe(res)
  }catch{res.writeHead(404).end('Not found')}
 }
 return http.createServer(route)
}
module.exports=preview
if(require.main===module){
 const port=Number(process.argv[2]||4173),host='127.0.0.1'
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('Choose a port between 1 and 65535.')
 const srv=preview(path.join(__dirname,'dist'))
 srv.on('error',e=>{console.error(e.message);process.exitCode=1})
 srv.listen(port,host,()=>console.log('Open http://'+host+':'+port+'/ in a WebGL 2 browser. Press Ctrl+C to stop.'))
}
