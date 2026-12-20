// Offline interaction prototype. No network and no real storage.
const controls=document.getElementById('states');
let example=[],mode='empty',sequence=0;
const demo={title:'Защитить практику 8',subject:'Инструменты ИИ',status:'todo',due:''};
function mock(payload,status=200){return new Response(JSON.stringify(payload),{status});}
window.fetch=async (_url,opt={})=>{
 if(!opt.method)return mock({tasks:[...example]});
 const token=sequence;
 await new Promise(r=>setTimeout(r,mode==='wait'?4000:650));
 if(token!==sequence||mode==='error')return mock({error:'Сервис временно недоступен.'},503);
 const task={id:editing||example.length+1,...JSON.parse(opt.body)};
 example=editing?example.map(x=>x.id===editing?task:x):[task,...example];
 return mock({task},editing?200:201);
};
controls.addEventListener('click',async event=>{
 const target=event.target.closest('button');
 if(!target||saving)return;
 sequence++;
 mode=target.value;
 example=[];await load();
 if(mode==='empty')return;
 openTask(null);
 byId('title').value=demo.title;byId('subject').value=demo.subject;
 if(mode==='wait'||mode==='error'||mode==='success')byId('form').requestSubmit();
});
