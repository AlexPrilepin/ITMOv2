'use strict';
const http = require('node:http');
const model = 'qwen3.5:4b';
const output = {
  type:'object', additionalProperties:false, required:['type','confidence'],
  properties:{type:{type:'string',enum:['bug','task','feature','unknown']},confidence:{type:'number',minimum:0,maximum:1}}
};
const format = {type:'object',additionalProperties:false,required:['output'],properties:{output}};
const origin='http://host.docker.internal:11434/api/chat';
function send(r,code,obj){
  r.writeHead(code,{'content-type':'application/json; charset=utf-8'});
  r.end(JSON.stringify(obj));
}
async function complete(req,res){
  if(req.method==='GET' && req.url==='/v1/models')
    return send(res,200,{object:'list',data:[{id:model,object:'model',owned_by:'ollama',created:0}]});
  if(req.method!=='POST'||req.url!=='/v1/chat/completions')
    return send(res,404,{error:{message:'Unknown route'}});
  let text='';
  req.setEncoding('utf8');
  for await(const chunk of req){text+=chunk;if(text.length>65536)throw Error('Input too long')}
  const request=JSON.parse(text);
  if(request.model!==model || !Array.isArray(request.messages))throw Error('Check model name and messages');
  const messages=request.messages.map(({role,content})=>{
    if(Array.isArray(content))content=content.map(x=>x.text??'').join('\n');
    if(typeof content!=='string'||!['system','user','assistant'].includes(role))throw Error('Text messages only');
    return {role,content};
  });
  const r=await fetch(origin,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({model,messages,format,stream:false,think:false,options:{temperature:0,num_predict:100}}),
    signal:AbortSignal.timeout(120000)});
  if(!r.ok)throw Error('Ollama HTTP '+r.status);
  const response=await r.json();
  if(!response.done||response.done_reason==='length')throw Error('Ollama output incomplete');
  const content=response.message.content;
  const answer=JSON.parse(content)?.output;
  if(!answer || !output.properties.type.enum.includes(answer.type) || !Number.isFinite(answer.confidence)
      || answer.confidence<0 || answer.confidence>1)throw Error('Invalid Ollama classification');
  const meta={id:'chatcmpl-'+Date.now(),created:Math.floor(Date.now()/1000),model};
  const message={role:'assistant',content};
  if(request.stream){
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
    for(const [delta,finish_reason] of [[message,null],[{},'stop']])
      res.write('data: '+JSON.stringify({...meta,object:'chat.completion.chunk',choices:[{index:0,delta,finish_reason}]})+'\n\n');
    res.end('data: [DONE]\n\n');
  }else send(res,200,{...meta,object:'chat.completion',choices:[{index:0,message,finish_reason:'stop'}]});
}
let queue=Promise.resolve();
http.createServer((req,res)=>{
 queue=queue.then(()=>complete(req,res)).catch(err=>{
   const message=err instanceof SyntaxError?'Invalid JSON':err.message;
   if(!res.headersSent)send(res,502,{error:{message,type:'local_ollama_error'}});
   else res.end();
 });
}).listen(8787,'0.0.0.0');
