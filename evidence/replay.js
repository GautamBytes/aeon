'use strict';
const el = id => document.getElementById(id);
const horizon='https://horizon-testnet.stellar.org/transactions/';
const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:7})+' XLM';
const frames=[
 ['Create','A new vault opens','The registry creates a Soroban vault on Stellar Testnet. The owner chooses a one-minute check-in interval to make the rehearsal quick.','clock',0,0,0],
 ['Fund','The owner deposits 10 XLM','The disposable owner wallet transfers ten test lumens into this vault. The balance is ready, but the owner still needs to choose a split.','courier',10,0,0],
 ['Seal','Two cards, one commitment','The owner chooses 60% and 40%. Each heir gets a private card. The transaction records a single commitment to the plan. The browser then reloads and restores the cards from a private backup.','mail',10,0,0,'sealed'],
 ['Check in','The clock starts again','A virtual passkey authorizes the local service to send an owner check-in. A separate tool confirms the first card’s entitlement while the clock still has 45 seconds left. No payout occurs yet.','clock',10,0,0,'sealed'],
 ['Claim 1','Six lumens reach the first heir','After the window closes, the first heir rehearses a payment, then claims from a separate profile. The account credit confirms the transfer. When the heir tries the same card again, AEON blocks it.','mail',4,6,0,'payout'],
 ['Claim 2','The last four go to the second heir','Another browser profile uses the other card. Its account receives the remaining balance. The owner refreshes the vault and sees 100% claimed.','planet',0,6,4,'second']
];
const images={sealed:'Owner dashboard with private cards masked',payout:'First heir’s 6 XLM confirmation',second:'Second heir’s 4 XLM confirmation',settled:'Final owner view showing zero XLM',guardian:'Guardian hold confirmation','mobile-credit':'Recovery after restart in a mobile browser profile'};
const track=document.querySelector('.track');
const tx=(title,id,effects=false)=>'<a target="_blank" rel="noreferrer" href="'+horizon+id+(effects?'/effects':'')+'">'+title+' ↗</a>';
const thumb=(file,label)=>'<button class="thumb" data-image="'+file+'">'+label+' ↗</button>';
const field=(key,val)=>'<dt>'+key+'</dt><dd>'+val+'</dd>';
const code=v=>'<code>'+v+'</code>';
let index=0;
function select(i){
 index=i;
 const [label,title,story,asset,balance,first,second,file]=frames[i];
 const r=records.main.steps[i],credit=records.main.credits[i-4],hash=r.receipt.split('/').pop();
 Array.from(track.children).forEach((b,j)=>{if(j===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current')});
 el('position').textContent='Step '+(i+1)+' of 6';
 el('title').textContent=title;
 el('story').textContent=story;
 el('friend').src='../assets/'+asset+'.svg';
 el('remaining').textContent=fmt(balance);
 el('one').textContent=fmt(first);
 el('two').textContent=fmt(second);
 document.querySelector('.meter').setAttribute('aria-label',fmt(balance)+' in vault, '+fmt(first)+' paid to first heir, '+fmt(second)+' to second');
 document.querySelectorAll('.meter i').forEach((bar,j)=>bar.style.transform='scaleX('+[i?1:0,first/10,second/10][j]+')');
 el('previous').disabled=i===0;
 el('next').textContent=i===5?'Replay from start ↻':'Next transaction →';
 el('reference').textContent='Ledger '+Number(r.ledger).toLocaleString('en-US')+'  ·  '+hash.slice(0,7)+'…'+hash.slice(-7);
 el('tx').href=r.receipt+(credit?'/effects':'');
 el('tx').textContent=credit?'Verify credit ↗':'Open on Stellar ↗';
 el('evidence').innerHTML='<dl>'+field('Action',r.action)+field('Vault',code(records.main.vault))+field('Transaction',code(hash))+field('Fee paid',fmt(r.fee_stroops/1e7))+(credit?field('Effect',code(credit.type)+' · '+credit.amount+' XLM')+field('Recipient',code(credit.account))+field('UTC',credit.created_at.replace('T',' ').replace('Z','')):i===3?field('Rehearsal','Membership and signature verified at ledger '+records.main.rehearsal.ledger+'. No payment submitted.'):'')+'</dl><div class="linkrow">'+(credit?tx('View transaction',hash):'')+(file?thumb(file,'View app screen'):'')+(i===5?thumb('settled','See final balance'):'')+'</div>';
 const heading=el('title');heading.classList.remove('arrive');requestAnimationFrame(()=>heading.classList.add('arrive'));
}
frames.forEach(([name],i)=>{
 const b=document.createElement('button');
 b.innerHTML='<span>'+(i+1)+'</span>'+name;
 b.onclick=()=>select(i);track.append(b)
});
el('previous').onclick=()=>select(Math.max(0,index-1));
el('next').onclick=()=>select((index+1)%frames.length);
el('details').onclick=()=>{
 const d=el('details');const opened=el('evidence').hidden;
 el('evidence').hidden=!opened;d.setAttribute('aria-expanded',String(opened));d.textContent=opened?'Close receipt −':'Inspect receipt +'
};
select(0);
const {guardian:g,wallet:w,restart:d,photo:p,upgrade:u}=records;
const trials=[
 ['A','…someone loses a protected card?', 'The owner rehearsed an encrypted backup, reloaded and restored both cards. Before the first payout, the owner replaced the entire plan. The old card still opened with its code and key file, but no longer matched the vault. A browser collected 6 test XLM with the replacement QR. The command-line tool collected 4. Replacing the plan after a payout is disabled.', 'CDOYARERQMZWGDBSUV3YH6UBMQLBQSA3EM5UJ2NZUAIX4JMOP5JZMPPG',
 tx('First seal','0903a98ae804cf0060224ba83d80e52b02107970fafbbee9797ddf9523b6db96')+tx('Replacement seal','f344792f5955458a176a1d7336cf92f8bd894b3d93928e3f916b049f6895ddd0')+tx('Browser · 6 XLM','9f107bd7a1299180cd2bd8e27660bb9e3ec0b245139a60122000c48203327bea',true)+tx('CLI · 4 XLM','6b635d83c275222ee23c004eb293144c7c5958d6d2c246beca4f056c5784bd58',true)],
 ['B','…two claims race and money arrives late?', 'Two fee payers submitted the same claim against 10,001 stroops. One payment of 6,000 went through. A later transfer added 10,000 stroops. The first payment had already fixed the split, so the second heir received 4,001 including rounding. Only then could the owner recover the extra 10,000. The vault ended at zero. One stroop is 0.0000001 XLM.', 'CDJQD3O6OLZRGWEVWEFQ7M7GDKAWBYTITZMIP26JPD7L4GL7W3UIZS36',
 tx('Deposit','ab54684dc3018f046d76b0db378968fd054f7dc2c05ec9997c234b518e774720')+tx('First payment','570156c8754bb507b9da64128783bfda1d634aafb223d3dff5a09b560573be9e',true)+tx('Failed duplicate','ff269fdfad7fc4093f98f34fc64392f55ea1159f40c3e72ef71a5d2d65807023')+tx('Late transfer','87b1ed5568093fca271e1f5dbdfa0a7d9d707c3e464e0e38a54c22457f1c98c7',true)+tx('Final share','743f1439699451f5a8e1fe0bd66e63cb99400b5905ea3afb718dcbe6b8787d0e',true)+tx('Surplus return','0687fe673e53e677bc808310f6bf1b327178721e8905a23caaf883625729df55',true)],
 ['C','…a guardian needs more time?', 'An appointed guardian added five minutes to a different vault’s waiting period. The owner revoked that hold and replaced the plan with a 55/45 split. The old card failed the check. The independent command-line tool predicted and paid exactly 5,501 stroops (0.0005501 test XLM) to the new 55% card. The other share stayed unclaimed.',g.vault,
 g.steps.map((r,i)=>tx(r.action,r.receipt.split('/').pop(),i===8)).join('')+thumb('guardian','View guardian screen')],
 ['D','…a deposit confirmation disappears?', 'The browser lost its response after one successful deposit. AEON checked the balance before retrying, so no second deposit was sent. After a full server restart, the disposable owner lost signing access. A fresh mobile WebKit profile read the rendered PDF card and collected 6 test XLM. A phone photo of the second card later simulated a 4 XLM payment. That share remained unspent at verification.',d.vault,d.receipts.map((r,i)=>tx(['Create','Deposit','Seal','Check in','6 XLM credit'][i],r.hash,i===4)).join('')+thumb('mobile-credit','View recovery screen')],
 ['E','…the owner reconnects a wallet?', 'The Varial 5.54.0 extension signed five owner actions. After disconnecting and reloading, the same account reopened the vault by ID and checked in again. The check-in counter reached two. No heir claimed. The wallet showed an insufficient-fee warning despite a positive ledger balance. The cause is unresolved. This trial used one Mac.',w.actions[0].vault,w.actions.map((r,i)=>tx(['Create','Deposit','Seal','Check-in 1','Check-in 2'][i],r.hash)).join('')],
 ['F','…the vault code changes?', 'In a separate command-line run the registry switched the vault from V1 to V2. A claim unwound funds from a Blend-compatible test pool and paid 6.0000001 test XLM. This run used a software P-256 key. It demonstrates a governed upgrade and test yield adapter. It does not establish live mainnet returns.',u.contracts.aeonVault, Object.entries({deployVault:'Create',supplyToYield:'Supply',proposeUpgradeV2:'Propose',executeUpgradeV2:'Upgrade',setGuardianDelayV2:'V2 delay',claimEstateAlice:'Claim'}).map(([k,title])=>tx(title,u.transactions[k],k==='claimEstateAlice')).join('')],
 ['G','…the vault needs storage renewal?', 'The dashboard estimates how long the vault, registry, shared reference and both sets of contract code will remain available. We renewed this vault on December 20, 2026. Its new storage limit was ledger 6,869,681. Renewal preserved the balance and configuration. An archived entry can require a separate restoration.', 'CAAZWSHF46SWY7FEVAJDLLSWFO376EG5KBG3OAQHN3LG6RU5JMKLQOW2',
 tx('Storage renewal','12b8a28791a6bec66837a665061412b1885e621611c08cb49e4716c539f4d091')+'<a href="https://github.com/GautamBytes/aeon/blob/main/docs/PROTECTION.md" target="_blank" rel="noreferrer">Read the storage guide ↗</a>']
];
trials.forEach(([letter,q,body,vault,links])=>{
 const details=document.createElement('details');
 details.innerHTML='<summary data-label="TRIAL '+letter+'">'+q+'</summary><div class="casebody"><p>'+body+'</p><strong>Vault </strong>'+code(vault)+'<div class="linkrow">'+links+'</div></div>';
 el('cases').append(details)
});
const dialog=document.querySelector('dialog');
document.addEventListener('click',e=>{
 const target=e.target.closest('[data-image]');
 if(!target)return;
 const file=target.dataset.image;
 const image=dialog.querySelector('img');image.src='../assets/'+file+'.png';image.alt=images[file];
 dialog.setAttribute('aria-label',images[file]);dialog.showModal();dialog.scrollTop=0;
});
const video=el('video'),play=el('play');
play.hidden=false;
video.controls=false;
const issue=document.createElement('p');
issue.id='videoIssue';
issue.setAttribute('role','status');
issue.hidden=true;
video.parentElement.after(issue);
window.addEventListener('pagehide',()=>video.pause());
play.onclick=async()=>{
 issue.hidden=true;video.controls=true;play.hidden=true;
 try{await video.play();video.focus()}catch{
   issue.textContent='Playback interrupted. Try again or use the film download and transcript below.';
   issue.hidden=false;video.controls=false;play.hidden=false;
 }
};
video.onended=()=>{video.controls=false;play.hidden=false};

const chapters=el('chapters');
chapters.hidden=false;
chapters.onchange=()=>{
 if(chapters.value==='')return;
 const seconds=Number(chapters.value);
 chapters.value='';
 if(video.readyState)video.currentTime=seconds;
 else video.onloadedmetadata=()=>{video.onloadedmetadata=null;video.currentTime=seconds};
 play.click();
};
