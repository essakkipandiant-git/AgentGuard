(() => {
  const body = document.body;
  const toggle = document.querySelector('.menu-toggle');
  const overlay = document.querySelector('.mobile-overlay');
  const menu = document.querySelector('.mobile-menu');
  const links = document.querySelectorAll('.mobile-menu a');
  const closeMenu = () => { body.classList.remove('menu-open'); toggle?.setAttribute('aria-expanded','false'); toggle?.setAttribute('aria-label','Open menu'); if(menu) menu.hidden=true; if(overlay) overlay.hidden=true; };
  const openMenu = () => { body.classList.add('menu-open'); toggle?.setAttribute('aria-expanded','true'); toggle?.setAttribute('aria-label','Close menu'); if(menu) menu.hidden=false; if(overlay) overlay.hidden=false; };
  toggle?.addEventListener('click',()=>toggle.getAttribute('aria-expanded')==='true'?closeMenu():openMenu()); overlay?.addEventListener('click',closeMenu); links.forEach(link=>link.addEventListener('click',closeMenu)); document.addEventListener('keydown',e=>{if(e.key==='Escape') closeMenu()}); window.addEventListener('resize',()=>{if(innerWidth>720) closeMenu()});

  const metrics=document.querySelectorAll('.metric');
  metrics.forEach(metric=>{const setActive=active=>{metric.classList.toggle('is-active',active);metric.setAttribute('aria-expanded',String(active))};metric.addEventListener('click',()=>{const next=!metric.classList.contains('is-active');metrics.forEach(item=>item!==metric&&item.classList.remove('is-active'));setActive(next)});metric.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActive(!metric.classList.contains('is-active'))}if(e.key==='Escape')setActive(false)})});

  const easeOutCubic=t=>1-Math.pow(1-t,3); const values=document.querySelectorAll('[data-target]');
  const animateMetric=(element,index)=>{if(element.dataset.counted)return;element.dataset.counted='true';const target=Number(element.dataset.target), decimals=Number(element.dataset.decimals||0), duration=1500+index*80, start=performance.now()+480+index*90;const tick=now=>{if(now<start)return requestAnimationFrame(tick);const p=Math.min((now-start)/duration,1);element.textContent=(target*easeOutCubic(p)).toFixed(decimals);if(p<1)requestAnimationFrame(tick)};requestAnimationFrame(tick)};
  const revealObserver=new IntersectionObserver((entries,observer)=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('visible');observer.unobserve(entry.target)}}),{threshold:.14}); document.querySelectorAll('.reveal').forEach(el=>revealObserver.observe(el));
  const stats=document.querySelector('.stats-footer'); if(stats)new IntersectionObserver((entries,observer)=>{if(entries.some(e=>e.isIntersecting)){values.forEach(animateMetric);observer.disconnect()}},{threshold:.25}).observe(stats);

  const navLinks=document.querySelectorAll('.desktop-nav a, .mobile-menu a'); const sections=[...document.querySelectorAll('main section[id], .final-cta[id]')];
  const navObserver=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){navLinks.forEach(link=>link.classList.toggle('active',link.getAttribute('href')===`#${entry.target.id}`))}}),{rootMargin:'-35% 0px -55% 0px',threshold:0}); sections.forEach(section=>navObserver.observe(section));

  document.querySelectorAll('.control-toggle').forEach(button=>button.addEventListener('click',()=>button.classList.toggle('active')));
  document.querySelectorAll('.state').forEach(button=>button.addEventListener('click',()=>{const states=['allow','approval','deny'];const labels={allow:'ALLOW',approval:'APPROVAL',deny:'DENY'};const current=button.dataset.state;const next=states[(states.indexOf(current)+1)%states.length];button.dataset.state=next;button.className=`state ${next}`;button.textContent=labels[next]}));
  document.querySelectorAll('.arch-node').forEach(node=>{node.addEventListener('mouseenter',()=>document.querySelectorAll('.arch-node').forEach(other=>{if(other.dataset.node===node.dataset.node)other.classList.add('highlight')}));node.addEventListener('mouseleave',()=>document.querySelectorAll('.arch-node').forEach(other=>other.classList.remove('highlight')))});

  const approvalResult=document.querySelector('.approval-result'); document.querySelector('.approve-button')?.addEventListener('click',()=>{approvalResult.textContent='ACTION APPROVED / QUEUED FOR EXECUTION';approvalResult.style.color='#b9d0b2'}); document.querySelector('.deny-button')?.addEventListener('click',()=>{approvalResult.textContent='ACTION BLOCKED / POLICY ENFORCED';approvalResult.style.color='#c79393'});
  const search=document.querySelector('#audit-search'), filter=document.querySelector('#audit-filter'), chips=document.querySelectorAll('.filter-chip'), rows=[...document.querySelectorAll('.audit-row[data-result]')];
  const applyAuditFilter=()=>{const query=(search?.value||'').toLowerCase(), selected=filter?.value||'all';rows.forEach(row=>{const matchesText=row.textContent.toLowerCase().includes(query);const matches=selected==='all'||row.dataset.result===selected||((selected==='blocked'||selected==='approval')&&row.dataset.result===selected);row.hidden=!(matchesText&&matches)});chips.forEach(chip=>chip.classList.toggle('active',chip.dataset.filter==='all'?selected==='all':chip.dataset.filter===selected))};
  search?.addEventListener('input',applyAuditFilter);filter?.addEventListener('change',applyAuditFilter);chips.forEach(chip=>chip.addEventListener('click',()=>{const value=chip.dataset.filter;filter.value=value==='approval'?'approved':value;applyAuditFilter()}));
  document.querySelector('#run-code')?.addEventListener('click',event=>{const button=event.currentTarget;const output=document.querySelector('#terminal-output');button.textContent='RUNNING…';output?.classList.add('typing');setTimeout(()=>{if(output)output.innerHTML='<span>AGENTGUARD / POLICY ENGINE</span><b>ACTION: CHARGE</b><b>AGENT: finance-agent</b><b>RISK: HIGH</b><strong>RESULT: APPROVAL_REQUIRED</strong>';button.textContent='RUN AGAIN'},700)});
  const flowObserver=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.querySelectorAll('.product-flow span').forEach((step,index)=>setTimeout(()=>step.classList.add('lit'),index*170));flowObserver.unobserve(entry.target)}}),{threshold:.3});const flow=document.querySelector('.product-flow');if(flow)flowObserver.observe(flow);
})();

;(()=>{
const $=s=>document.querySelector(s)
const panel=$('#signin'), form=$('.signin-form'), error=$('.signin-error'), password=form.elements['signin-password']
let register=false,origin=null
const mode=document.createElement("button")
mode.className="signin-provider"
mode.type="button"
mode.hidden=true
mode.style.display="none"
form.before(mode)
let cloud=false
function switchMode(enabled){
 cloud=enabled
 mode.textContent=cloud?"Switch to local account":"Use Supabase account"
 $('.signin-status').textContent=cloud?"AGENTGUARD / SUPABASE":"AGENTGUARD / LOCAL WORKSPACE"
 form.elements.invite.parentElement.hidden=cloud
 form.elements.invite.parentElement.style.display=cloud?'none':''
 password.minLength=cloud&&!register?1:10
 password.value=""
 error.hidden=true
}
mode.onclick=async()=>{
 if(cloud)return switchMode(false)
 mode.disabled=true
 mode.textContent="Checking Supabase…"
 try{
 const res=await fetch('/api/cloud-status',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
 const status=await res.json()
 if(!status.available)throw Error(status.message||'Cannot contact Supabase.')
 switchMode(true)
 }catch(e){
 error.hidden=false
 error.textContent=e.message+' Local sign-in is still selected.'
 mode.textContent='Retry Supabase'
 }finally{mode.disabled=false}
}
fetch('/api/config',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json()).then(config=>{
 if(config.supabase){mode.hidden=false;mode.style.display=''}
}).catch(()=>{})
function open(create=false){
 if(panel.hidden)origin=document.activeElement
 register=create
 panel.hidden=false
 document.body.style.overflow='hidden'
 $('#registration').hidden=!register
 $('#signin-title').innerHTML=register?'Secure your agents.<br><em>Create a workspace.</em>':'Sign in to your<br><em>control plane.</em>'
 $('.signin-intro').textContent=register?'Create a workspace or join with an invitation code.':'Access your governed agents, policies and live operational activity.'
 $('.signin-submit').firstChild.textContent=register?'Create account ':'Sign in '
 $('.signin-footer span').textContent=register?'Already registered?':'New to AgentGuard?'
 $('[data-create-account]').textContent=register?'Sign in':'Create an account'
 password.autocomplete=register?'new-password':'current-password'
 password.minLength=cloud&&!register?1:10
 password.placeholder=register?'At least 10 characters':'Enter your password'
 error.hidden=true
 form.elements[register?'workspace':'signin-email'].focus()
}
function close(){
 panel.hidden=true;document.body.style.overflow='';form.reset();password.type='password';origin?.focus()
 if(['/register','/login'].includes(location.pathname)||location.hash==='#signin')history.replaceState({},'','/')
}
async function request(op,data={}){
 const submit=$('.signin-submit')
 submit.disabled=true
 try{
 const res=await fetch('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 const result=await res.json()
 if(!res.ok)throw Error(result.error)
 if(result.confirmation){open(false);error.hidden=false;error.textContent='Confirm your email, then sign in with Supabase.';return}
 location.assign('/app')
 }catch(e){if(panel.hidden)open();error.hidden=false;error.textContent=e.message}
 finally{submit.disabled=false}
}
document.querySelectorAll('a[href="#signin"]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();open(a.hasAttribute('data-create-account')&&!register)}))
document.querySelectorAll('[data-close-signin]').forEach(el=>el.onclick=close)
document.querySelectorAll('[data-demo]').forEach(el=>el.onclick=e=>{e.preventDefault();request('demo')})
document.addEventListener('keydown',e=>{if(!panel.hidden&&e.key==='Escape')close()})
$('.signin-show-password').onclick=e=>{
 password.type=password.type==='text'?'password':'text'
 e.currentTarget.setAttribute('aria-label',password.type==='text'?'Hide password':'Show password')
}
form.onsubmit=e=>{
 e.preventDefault()
 const data=new FormData(form)
 request(register?'register':'login',{cloud,name:data.get('workspace'),invite:data.get('invite'),email:data.get('signin-email'),password:data.get('signin-password')})
}
if(['/register','/login'].includes(location.pathname)||location.hash==='#signin')open(location.pathname==='/register')
})()

