// Minimal UI test double for Node. Browser captures use the real HTML and jQuery UI.
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
export const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
export function client(fetch,code=source){
 const elements={}, events={};
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.className='';this.value='';this.text='';this.validity={valid:true};this.classList={toggle:()=>{}};}
  set textContent(s){this.text=String(s);this.children=[];}
  get textContent(){return this.text+this.children.map(x=>x.textContent).join('');}
  append(...kids){this.children.push(...kids);}
  replaceChildren(...kids){this.children=kids;if(this.tag==='select')this.value=kids[0]?.value??'';}
  setAttribute(k,v){this[k]=v;}
  focus(){doc.activeElement=this;}
  addEventListener(name,fn){this['on'+name]=fn;}
  cloneNode(){return new Element(this.tag);}
  querySelectorAll(s){return this.children.flatMap(c=>[...(c.tag===s||c.className.split(' ').includes(s.substring(1))&&s.startsWith('.')?[c]:[]),...c.querySelectorAll(s)]);}
  querySelector(s){return this.querySelectorAll(s)[0];}
  click(){if(!this.disabled)return this.onclick?.();}
 }
 for(const [raw,tag,id] of html.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"[^>]*>/g)){
  const item=elements[id]=new Element(tag);item.disabled=raw.includes(' disabled');item.hidden=raw.includes(' hidden');
 }
 const doc={getElementById:id=>elements[id],createElement:t=>new Element(t),createTextNode:s=>Object.assign(new Element('text'),{textContent:s}),querySelector:()=>new Element('svg')};
 const win={addEventListener:(k,f)=>events[k]=f,dispatchEvent:e=>events[e.type]()};
 function $(s){
  const items=s.split(',').map(k=>elements[k.slice(1)]), first=items[0];
  if(items.some(x=>!x))throw Error('Missing element '+s);
  return {
   removeAttr(){first.hidden=false;return this;},
   dialog(a,k,v){if(typeof a==='object'){first.options=a;first.hidden=true;}
    if(a==='open'){first.hidden=false;first.options.open();}
    if(a==='close'&&first.options.beforeClose())first.hidden=true;
    if(a==='option')first.options[k]=v;
    return this;},
   button(a,k,v){for(const x of items){
    if(a==='enable'||a==='disable')x.disabled=a==='disable';
    if(a==='option'&&k==='label')x.textContent=v;
   }return this;},
   progressbar(a,v){first.percent=v??a.value;}
  };
 }
 class Option extends Element{constructor(label,value){super('option');this.textContent=label;this.value=value;}}
 vm.runInNewContext(code,{document:doc,window:win,fetch,Option,$,innerWidth:1150,AbortSignal,Event});
 return {e:elements,submit:()=>elements.form.onsubmit({preventDefault(){}}),doc};
}
