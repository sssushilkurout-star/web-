const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const shops=[{name:"Maa Tarini Grocery",distance:"0.8 km away",area:"Unit 4 Market area",icon:"🏪"},{name:"Fresh Basket Store",distance:"1.4 km away",area:"Bapuji Nagar",icon:"🥬"},{name:"City Daily Needs",distance:"2.1 km away",area:"Saheed Nagar",icon:"🛍️"},{name:"Sahoo General Store",distance:"2.7 km away",area:"Rasulgarh",icon:"🏬"}];
let online=false,requested=new Set(),dismissed=new Set(),completed=0;
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>t.classList.remove("show"),2600)}
function openModal(title,msg){$("#modalTitle").textContent=title;$("#modalText").textContent=msg;$("#modal").classList.remove("hidden")}
function closeModal(){$("#modal").classList.add("hidden")}
function navigate(page){$(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+page));$(".nav").forEach(b=>b.classList.toggle("active",b.dataset.page===page));$(".mobile-tab").forEach(b=>b.classList.toggle("active",b.dataset.page===page));$(".sidebar").classList.remove("open");window.scrollTo({top:0,behavior:"smooth"})}
$(".nav").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));$(".mobile-tab").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.page)));
$$("[data-goto]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.goto)));
$("#menuBtn").addEventListener("click",()=>$(".sidebar").classList.toggle("open"));
$("#todayLabel").textContent=new Intl.DateTimeFormat("en-IN",{weekday:"short",day:"numeric",month:"short"}).format(new Date()).toUpperCase();
function renderShops(){
 const make=(shop,i)=>dismissed.has(i)?"":'<article class="shop-card"><div class="shop-icon">'+shop.icon+'</div><div class="shop-info"><b>'+shop.name+'</b><small class="distance">'+shop.distance+'</small><small>'+shop.area+'</small></div><div class="shop-actions"><button class="shop-action" data-request="'+i+'" '+(requested.has(i)?"disabled":"")+'>'+(requested.has(i)?"Request sent":"Request delivery")+'</button><button class="skip-action" data-skip="'+i+'">Skip</button></div></article>';
 const html=shops.map(make).join("");
 $("#homeShops").innerHTML=html;$("#requestShops").innerHTML=html;
 $$("[data-request]").forEach(btn=>btn.addEventListener("click",()=>{const i=Number(btn.dataset.request);requested.add(i);renderShops();toast("Delivery request sent to "+shops[i].name);openModal("Request sent to seller","You have requested this delivery opportunity. The shop will review your rider profile. Pickup, buyer and payment details remain hidden until the seller approves and assigns the delivery.")}));
 $$("[data-skip]").forEach(btn=>btn.addEventListener("click",()=>{dismissed.add(Number(btn.dataset.skip));renderShops();toast("Shop request dismissed.")}));
 $("#requestBadge").textContent=shops.length-requested.size-dismissed.size;
}
renderShops();
$("#onlineToggle").addEventListener("click",()=>{online=!online;$("#onlineCard").classList.toggle("is-online",online);$("#onlineTitle").textContent=online?"You're online":"You're offline";$("#onlineSub").textContent=online?"You're available for nearby delivery opportunities.":"Go online when you're ready to receive delivery requests.";toast(online?"You are now online (demo)":"You are now offline (demo)")});
$("#locBtn").addEventListener("click",()=>{if(!navigator.geolocation){toast("Location is not available in this browser.");return}$("#areaLabel").textContent="Getting location…";navigator.geolocation.getCurrentPosition(pos=>{$("#areaLabel").textContent=pos.coords.latitude.toFixed(3)+", "+pos.coords.longitude.toFixed(3);toast("Location read on this device. Not sent to a server.")},()=>{$("#areaLabel").textContent="Location permission unavailable";toast("Allow location access to use this feature.")},{enableHighAccuracy:true,timeout:10000})});
$("#bellBtn").addEventListener("click",()=>toast("No new notifications in this demo."));
$("#modalClose").addEventListener("click",closeModal);$("#modalOk").addEventListener("click",closeModal);$("#modal").addEventListener("click",e=>{if(e.target.id==="modal")closeModal()});
function unlockDemo(){ $("#lockedDelivery").classList.add("hidden");$("#activeDelivery").classList.remove("hidden");$("#deliveryStatus").textContent="Seller approved";$("#deliveryStatus").className="pill green-pill";$("#khataCard").classList.remove("hidden");navigate("delivery");toast("Demo seller approval: details unlocked.");}
$("#pickupBtn").addEventListener("click",()=>{$("#pickupBtn").classList.add("hidden");$("#pickupStep").classList.add("done");$("#pickupStep").querySelector("i").textContent="✓";$("#otpBox").classList.remove("hidden");toast("Pickup marked in demo. Ask buyer for OTP after handover.")});
$("#verifyOtp").addEventListener("click",()=>{if($("#otpInput").value.trim()!=="123456"){toast("Incorrect demo OTP. Try 123456.");return}$("#deliverStep").classList.add("done");$("#deliverStep").querySelector("i").textContent="✓";$("#otpBox").classList.add("hidden");$("#deliveryStatus").textContent="Delivered";$("#deliveryStatus").className="pill green-pill";completed++;$("#completedCount").textContent=completed;toast("Demo delivery completed. Real OTP verification requires backend.")});
$("#shopMap").addEventListener("click",()=>window.open("https://www.google.com/maps/search/?api=1&query=Main+Market+Road+Bhubaneswar","_blank","noopener"));
$("#buyerMap").addEventListener("click",()=>window.open("https://www.google.com/maps/search/?api=1&query=Bhubaneswar+Odisha","_blank","noopener"));
$("#saveProfile").addEventListener("click",()=>{$("#profileMsg").textContent="Demo only: profile changes are not saved to a server.";toast("This preview does not save profile data.")});
$("#supportContact").addEventListener("click",()=>toast("Support contact will be configured with NearKart support details."));
$("#reportIssue").addEventListener("click",()=>openModal("Report an issue","Support ticket submission will be connected with the rider backend."));
// Preview-only helper to inspect the seller-approved rider screen.
window.demoSellerApproval=unlockDemo;
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal()});

let authMode="login";
$$("[data-auth]").forEach(btn=>btn.addEventListener("click",()=>{authMode=btn.dataset.auth;$$("[data-auth]").forEach(x=>x.classList.toggle("active",x===btn));$("#nameField").classList.toggle("hidden",authMode!=="register");$("#authSubmit").textContent=authMode==="login"?"Continue to rider app":"Create demo account";}));
$("#authForm").addEventListener("submit",e=>{e.preventDefault();$("#authMessage").textContent="Demo only: no account was created and no credentials were sent. Backend authentication is not connected.";toast("Authentication is a preview only.");navigate("home")});
$("#demoApprove")?.addEventListener("click",unlockDemo);

// Branded opening animation: icon, NearKart title and rider motion before the dashboard.
window.addEventListener("load",()=>{const splash=$("#splashScreen");if(!splash)return;window.setTimeout(()=>{splash.classList.add("splash-hide");window.setTimeout(()=>splash.remove(),650)},2300)});
