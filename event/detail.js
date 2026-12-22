{
const items=[...document.querySelectorAll('[data-lb]')];const dlg=document.getElementById('lb'),im=document.getElementById('lbi'),ct=document.getElementById('lbc');let i=0;
const show=n=>{i=(n+items.length)%items.length;const e=items[i];im.src=e.dataset.lb;im.alt=e.querySelector('img')?.alt||'';ct.textContent=(i+1)+' / '+items.length};
items.forEach((e,n)=>e.addEventListener('click',()=>{show(n);try{dlg.showModal()}catch(_){dlg.setAttribute('open','')}}));
dlg.querySelector('.x').onclick=()=>dlg.close();dlg.querySelector('.pv').onclick=e=>{e.stopPropagation();show(i-1)};dlg.querySelector('.nx').onclick=e=>{e.stopPropagation();show(i+1)};
dlg.addEventListener('click',e=>{if(e.target===dlg||e.target.classList.contains('lb'))dlg.close()});
document.addEventListener('keydown',e=>{if(!dlg.open)return;if(e.key==='ArrowLeft')show(i-1);if(e.key==='ArrowRight')show(i+1)});
let sx=null;dlg.addEventListener('touchstart',e=>sx=e.touches[0].clientX,{passive:true});dlg.addEventListener('touchend',e=>{if(sx===null)return;const d=e.changedTouches[0].clientX-sx;if(Math.abs(d)>40)show(i+(d<0?1:-1));sx=null});
}
