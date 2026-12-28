'use strict'
// A take consists of the ordinary glTF skin + animation, texture images and
// (where present) a compact bank of pose targets. All are same-origin assets.
const MotionWeb=(()=>{
  let active=null
  const fail=message=>{throw Error(message)}
  async function bytes(spec,load){
    const response=await fetch(spec.file,{signal:load.abort.signal})
    if(!response.ok)fail('A model file is unavailable ('+response.status+'). Reload the take to retry.')
    const stream=response.body?.getReader()
    if(!stream||typeof DecompressionStream!=='function')fail('Use a recent WebGL browser with native gzip support.')
    const blocks=[]
    let total=0
    for(;;){
      const {value,done}=await stream.read()
      if(done)break
      if(!load.current()){load.abort.abort();fail('Take changed.')}
      total+=value.byteLength
      if(total>Math.max(spec.wire,spec.size))fail('Model stream has an unexpected length.')
      blocks.push(value)
      load.completed+=value.byteLength
      load.tell('Opening '+load.name,Math.min(.75,.04+.71*load.completed/load.wire))
    }
    const raw=blocks[0]
    const decoded=total===spec.size&&!(raw?.[0]===31&&raw[1]===139)
    if(!decoded&&total!==spec.wire)fail('Model transfer was incomplete. Reload to retry.')
    const output=new Uint8Array(spec.size)
    const blob=new Blob(blocks)
    blocks.length=0
    let input=blob.stream()
    if(!decoded)input=input.pipeThrough(new DecompressionStream('gzip'))
    const decoder=input.getReader()
    let offset=0
    for(;;){
      const {done,value}=await decoder.read()
      if(done)break
      if(!load.current()){await decoder.cancel();fail('Take changed.')}
      if(offset+value.byteLength>output.byteLength)fail('Model size is incorrect.')
      output.set(value,offset)
      offset+=value.byteLength
    }
    if(offset!==output.length)fail('Model stream ended early. Refresh and try again.')
    return output.buffer
  }
  function decode(data){
    const u32=new Uint32Array(data), f32=new Float32Array(data)
    const targets={}
    if(u32[0]!==0x31524f4d)fail('Unknown animation compression.')
    let cursor=2
    for(let group=0;group<u32[1];group++){
      const key=u32[cursor++]+':'+u32[cursor++]
      const n=u32[cursor++],shapeCount=u32[cursor++],mask=u32[cursor++]
      if(n<1||n>5e6||shapeCount<1||shapeCount>512)fail('Invalid shape bank size.')
      const order=u32.subarray(cursor,cursor+n)
      cursor+=n
      const tmp=new Int16Array(3*n)
      const codes=new Uint32Array(4*n)
      const channels=targets[key]={}
      for(const field of ['position','normal']){
        if(field==='normal'&&!(mask&2))continue
        const bank=channels[field]=[]
        for(let t=0;t<shapeCount;t++){
          const scale=f32[cursor++],len=u32[cursor++],over=u32[cursor++],live=u32[cursor++]
          if(!len){bank.push(null);continue}
          if(len>n||live>n||over>len*4||cursor+len+over>u32.length)fail('Corrupt shape stream.')
          const packed=new Uint8Array(data,4*cursor,len*4)
          cursor+=len
          const end=cursor+over
          for(let i=0;i<packed.length;i++){
            const a=packed[i]
            codes[i]=a===255?u32[cursor++]:a
          }
          if(end!==cursor)fail('Shape stream is out of sync.')
          tmp.fill(0)
          let x=0,y=0,z=0,from=0,next=-1
          for(let j=0;j<=len;j++){
            next=j===len?n:next+codes[j]
            if(x||y||z)for(let i=from;i<next;i++){
              const k=3*order[i]
              tmp[k]=x;tmp[k+1]=y;tmp[k+2]=z
            }
            if(j===len)break
            const a=codes[j+len],b=codes[j+len*2],c=codes[j+len*3]
            x+=(a>>>1)^-(a&1)
            y+=(b>>>1)^-(b&1)
            z+=(c>>>1)^-(c&1)
            from=next
          }
          if(live>.52*n)bank.push({delta:tmp.slice(),idx:null,scale})
          else{
            const idx=n<65536?new Uint16Array(live):new Uint32Array(live)
            const delta=new Int16Array(3*live)
            let o=0,q=0
            for(let j=0,k=0;j<n;j++,k+=3)if(tmp[k]||tmp[k+1]||tmp[k+2]){
              idx[o++]=j
              delta[q++]=tmp[k];delta[q++]=tmp[k+1];delta[q++]=tmp[k+2]
            }
            if(o!==live)fail('Shape vertex count mismatch.')
            bank.push({delta,idx,scale})
          }
        }
      }
      if(mask&4){
        const count=u32[cursor++],size=3*(shapeCount+1)*count
        if(!count||count>n||!channels.normal||cursor+count+size>u32.length)fail('Corrupt hand normals.')
        const idx=u32.slice(cursor,cursor+count)
        cursor+=count
        if(idx[count-1]>=n)fail('Invalid normal index.')
        channels.normal.exact={idx,values:f32.slice(cursor,cursor+size)}
        cursor+=size
      }
    }
    if(cursor!==u32.length)fail('Unexpected trailing animation data.')
    return targets
  }
  function coat(data,cfg){
    const n=cfg.count,packed=cfg.web
    if(n!==packed.count||n<1||n>2e6)fail('Guide count does not match the coat.')
    const output=new ArrayBuffer(n*64)
    new Int32Array(output,0,3*n).set(new Int32Array(data,0,3*n))
    const bary=new Uint16Array(data,n*12,2*n)
    const decoded=new Float32Array(output,12*n)
    let k=0
    for(let i=0;i<n;i++){
      const u=bary[i*2]/65535,v=bary[i*2+1]/65535
      decoded[k++]=u;decoded[k++]=v;decoded[k++]=1-u-v
    }
    let off=16*n
    const fields=new DataView(data)
    for(const count of [3*n,3*n,n]){
      const scale=fields.getFloat32(off,true);off+=4
      const source=new Int16Array(data,off,count)
      for(let j=0;j<count;j++)decoded[k+j]=source[j]*scale
      if(count!==n)k+=count
      off=(off+2*count+3)&~3
    }
    // Radius is the final field in the renderer's native layout.
    decoded.copyWithin(k+n*3,k,k+n)
    const rgb=new Uint8Array(data,off)
    if(rgb.length!==n*3)fail('Invalid strand colors.')
    for(let j=0;j<rgb.length;j++)decoded[k+j]=rgb[j]/255
    return output
  }
  async function load(clip,current){
    active?.abort.abort()
    const spec=clip.web
    const task=active={
      abort:new AbortController(),completed:0,name:clip.name,current,
      wire:spec.body.wire+(spec.shapes?.wire||0)+(spec.coat?.wire||0),
      tell(label,value){if(current())window.MotionBridge?.progress(label,value)}
    }
    task.tell('Opening '+clip.name,.02)
    try{
      const [data,poses]=await Promise.all([bytes(spec.body,task),spec.shapes?bytes(spec.shapes,task):null])
      if(!current())fail('Take changed.')
      task.tell('Binding '+clip.name,.79)
      const targets=poses?decode(poses):null
      task.tell('Lighting '+clip.name,.88)
      return {data,targets}
    }catch(e){task.abort.abort();throw e}
  }
  async function guides(cfg,current){
    const task=active
    const data=await bytes(cfg.web,task)
    if(!current())fail('Take changed.')
    return coat(data,cfg)
  }
  return {load,guides}
})()
