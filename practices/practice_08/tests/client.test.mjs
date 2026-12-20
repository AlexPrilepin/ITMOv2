import test from 'node:test';
import assert from 'node:assert/strict';
import {client,source} from './dom.mjs';
import {setImmediate as tick} from 'node:timers/promises';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
const task={id:1,title:'Защитить практику 8',subject:'Инструменты ИИ',due:'',status:'todo'};
const response=(data,status=200)=>new Response(JSON.stringify(data),{status});
async function mount(send,initial=[]){
 const ui=client((url,opts)=>opts.method?send(url,opts):response({tasks:initial}),process.env.MUTATION==='1'?source.replace("f.textContent='Не удалось сохранить.","f.textContent='"):source);
 await tick();return ui;
}
function fill(e){e.new.click();e.title.value=task.title;e.subject.value=task.subject;}
test('empty response → empty lanes, open and cancel dialog',async()=>{
 const {e,doc}=await mount();
 assert.equal(e.board.querySelectorAll('.empty').length,3);
 e.new.click();assert(!e.dialog.hidden);assert.equal(doc.activeElement,e.title);
 e.cancel.click();assert(e.dialog.hidden);
});
test('required fields and invalid input send no request',async()=>{
 let calls=0;const {e,submit}=await mount(()=>calls++);
 e.new.click();
 for(const [title,subject,expected] of [['  ','','Введите название'],['a','','3 символа'],['Тест','','Введите предмет'],['Тест','a','2 символа']]){
  e.title.value=title;e.subject.value=subject;await submit();assert(e.feedback.textContent.includes(expected));
 }
 assert.equal(calls,0);
});
test('pending → repeated form events → exactly one POST and one visible card',async()=>{
 let release,calls=0;
 const {e,submit}=await mount((url,opts)=>{calls++;assert.equal(url,'/api/tasks');assert.equal(opts.method,'POST');return new Promise(r=>release=r);});
 fill(e);const pending=submit();await submit();await submit();
 assert(e.save.disabled);assert.match(e.feedback.textContent,/Сохраняем/);assert.equal(calls,1);
 release(response({task},201));await pending;
 assert.equal(e.board.querySelectorAll('button').length,1);assert(e.board.textContent.includes(task.title));
 assert(e.dialog.hidden);assert(!e.save.disabled);assert.match(e.notice.textContent,/создана/);
});
test('server error → retry retains text and creates task',async()=>{
 let calls=0;
 const {e,submit}=await mount(()=>++calls===1?response({error:'Сбой'},503):response({task},201));
 fill(e);await submit();assert.match(e.feedback.textContent,/Не удалось сохранить/);assert.equal(e.title.value,task.title);
 assert(!e.dialog.hidden&&!e.save.disabled);await submit();assert(e.board.textContent.includes(task.title));
});
test('load failure → retry button → cards',async()=>{
 let n=0;
 const {e}=client(()=>++n===1?response({error:'Сбой'},500):response({tasks:[task]}));
 await tick();assert.equal(e.retry.hidden,false);await e.retry.click();assert(e.retry.hidden);assert(e.board.textContent.includes(task.title));
});
test('search, clear, filter subject and edit status',async()=>{
 const {e,submit}=await mount((url,opts)=>{assert.equal(url,'/api/tasks/1');assert.equal(opts.method,'PUT');return response({task:{...task,status:'done'}})},[task]);
 e.search.value='ничего';e.search.oninput();assert(!e.board.textContent.includes(task.title));
 e.reset.click();e.filter.value=task.subject;e.filter.onchange();e.board.querySelector('button').click();
 e.status.value='done';await submit();
 assert(e.board.querySelector('.done').textContent.includes(task.title));assert.equal(e.progress.percent,100);
});
test('client + temporary real Python HTTP + SQLite → create and load again',async t=>{
 const temp=mkdtempSync(join(tmpdir(),'semester-'));
 const child=spawn(process.env.PYTHON|| (process.platform==='win32'?'py':'python3'),['-u','-c',`import server,sys
with server.create(sys.argv[1]) as app:
 print(app.server_port)
 app.serve_forever()`,join(temp,"test.sqlite")],{cwd:fileURLToPath(new URL('../',import.meta.url)),stdio:['ignore','pipe','inherit']});
 t.after(async ()=>{
  if(child.exitCode===null&&child.signalCode===null&&child.pid){const exited=once(child,'exit');child.kill();await exited;}
  rmSync(temp,{recursive:true,force:true});
 });
 const port=(await createInterface({input:child.stdout})[Symbol.asyncIterator]().next()).value;
 assert.match(port,/^\d+$/);
 const api=(url,opts)=>fetch('http://127.0.0.1:'+port+url,opts);
 async function start(){
  const ui=client(api);const end=Date.now()+4000;
  while(ui.e.new.disabled&&Date.now()<end)await new Promise(r=>setTimeout(r,15));
  assert(!ui.e.new.disabled);return ui;
 }
 const {e,submit}=await start();fill(e);await submit();assert(e.board.textContent.includes(task.title));
 const fresh=await start();assert(fresh.e.board.textContent.includes(task.title));
});
