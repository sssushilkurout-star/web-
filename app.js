const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const SUPABASE_URL = "https://mfdiicegsgbcbvyeuxgi.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_I_ypFDUGPQdtct0U5FMhAQ_02rIepBx";
const db = window.supabase?.createClient ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
}) : null;
let nkPushListenersRegistered = false;
let currentUser = null, riderProfile = null, shopRows = [], deliveryRows = [], assignmentRequests = [], riderEarnings = {}, previousActiveIds = new Set(), refreshHandle = null, shopSearchTimer = null, recoveryMode = false, riderLocationWatchId = null, riderLocationProvider = null, riderLocationHeartbeatTimer = null, lastLocationUploadAt = 0, lastUploadedCoords = null, riderMaps = new Map();
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const initials = n => String(n || "Rider").trim().split(/\s+/).slice(0,2).map(x => x[0] || "").join("").toUpperCase();
const inr = value => new Intl.NumberFormat("en-IN", { style:"currency", currency:"INR", maximumFractionDigits:2 }).format(Number(value || 0));
function toast(m){const n=$("#toast");if(!n)return;n.textContent=m;n.classList.add("show");clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>n.classList.remove("show"),3000)}
function updateOfferCountdowns(){
 document.querySelectorAll("[data-offer-expiry]").forEach(el=>{
  const left=Math.max(0,Math.ceil((new Date(el.dataset.offerExpiry).getTime()-Date.now())/1000));
  if(left<=0){
   el.textContent="Offer expired · refreshing";
   el.closest(".rider-offer-card")?.querySelectorAll("[data-accept-offer],[data-reject-offer]").forEach(b=>b.disabled=true);
  }else{
   el.textContent="Accept within "+Math.floor(left/60)+":"+String(left%60).padStart(2,"0");
  }
 });
}
if(!window.nkOfferCountdownTimer)window.nkOfferCountdownTimer=setInterval(updateOfferCountdowns,1000);
function openModal(t,m){$("#modalTitle").textContent=t;$("#modalText").textContent=m;$("#modal").classList.remove("hidden")}
function closeModal(){$("#modal").classList.add("hidden")}
function navigate(page){if(!currentUser&&page!=="auth"){toast("Please sign in to open this section.");page="auth"}const target=$("#page-"+page);if(!target)return;$$(".page").forEach(p=>p.classList.toggle("active",p===target));$$(".nav").forEach(b=>b.classList.toggle("active",b.dataset.page===page));$$(".mobile-tab").forEach(b=>b.classList.toggle("active",b.dataset.page===page));$(".sidebar")?.classList.remove("open");document.documentElement.scrollTo({top:0,behavior:"smooth"});window.scrollTo({top:0,behavior:"smooth"})}
async function rpc(name,args={}){if(!db)throw new Error("Secure connection unavailable. Check your internet connection.");const {data,error}=await db.rpc(name,args);if(error)throw error;return data}
async function openRiderDeliveryFromPush(){
 if(!currentUser)return;
 const refreshed=await refreshLive(false);
 navigate("delivery");
 if(refreshed&&assignmentRequests.length)toast("New delivery request. Accept or reject it within 2 minutes.");
 setTimeout(()=>riderMaps.forEach(x=>x.map.invalidateSize()),180);
}
async function registerRiderPushToken(){
 if(!currentUser||!window.Capacitor?.isNativePlatform?.()||window.Capacitor.getPlatform?.()!=="android"||!window.NKPushNotifications)return;
 try{
  const Push=window.NKPushNotifications;
  let permission=await Push.checkPermissions();
  if(permission.receive!=="granted")permission=await Push.requestPermissions();
  if(permission.receive!=="granted")return;
  if(!nkPushListenersRegistered){
   await Push.addListener("registration",async token=>{
    try{if(token?.value)await rpc("register_push_token",{p_token:token.value,p_platform:"android-fcm",p_device_name:"NearKart Rider Android"})}
    catch(error){console.warn("Rider FCM token registration failed:",error?.message||error)}
   });
   await Push.addListener("registrationError",error=>console.warn("Rider FCM registration error:",error));
   await Push.addListener("pushNotificationReceived",async notification=>{
    const type=notification?.data?.type||"";
    if(type==="rider_delivery_request"){
     await openRiderDeliveryFromPush();
    }else{
     await refreshLive(false);
     toast(notification?.title||"NearKart update received.");
    }
   });
   await Push.addListener("pushNotificationActionPerformed",async action=>{
    const type=action?.notification?.data?.type||"";
    if(type==="rider_delivery_request"){
     await openRiderDeliveryFromPush();
    }else{
     await refreshLive(false);
     navigate("delivery");
    }
   });
   nkPushListenersRegistered=true;
  }
  // FCM uses these channel IDs. Create high-importance Android channels before token registration.
  if(Push.createChannel){
   await Promise.all([
    Push.createChannel({id:"orders_v3",name:"Delivery requests",description:"New NearKart delivery assignments",importance:5,sound:"default",vibration:true}),
    Push.createChannel({id:"offers_v3",name:"NearKart offers",description:"Nearby shop and service updates",importance:4,sound:"default",vibration:true})
   ]);
  }
  await Push.register();
 }catch(error){console.warn("Rider push setup failed:",error?.message||error);nkPushListenersRegistered=false}
}
function showSignedOut(message=""){
 recoveryMode=false;showAuthLoginView(message);
 document.body.classList.remove("signed-in","partner-gate");document.body.classList.add("signed-out");currentUser=null;riderProfile=null;shopRows=[];deliveryRows=[];assignmentRequests=[];riderEarnings={};
 if(refreshHandle)clearInterval(refreshHandle);refreshHandle=null;stopActiveRiderTracking();
 $("#sidebarRiderName").textContent="Rider account";$("#sidebarRiderStatus").textContent="Sign in to continue";$("#sidebarAvatar").textContent="RK";$("#topAvatar").textContent="RK";$("#signOutBtn").classList.add("hidden");$("button.nav[data-page=auth]").classList.remove("hidden");$$(".mobile-tab").forEach(b=>b.classList.remove("active"));
 $("#onlineToggle").disabled=true;$("#onlineTitle").textContent="Sign in to go online";$("#onlineSub").textContent="Your availability is shared only after a shop approves your rider profile.";
 $("#homeShops").innerHTML="";$("#requestShops").innerHTML="";$("#lockedDelivery").classList.remove("hidden");$("#activeDelivery").classList.add("hidden");$("#activeDelivery").innerHTML="";
 if(message)$("#authMessage").textContent=message;navigate("auth");
}
function showSignedIn(goHome=true){
 document.body.classList.remove("signed-out","partner-gate");document.body.classList.add("signed-in");
 $("#signOutBtn").classList.remove("hidden");$("button.nav[data-page=auth]").classList.add("hidden");
 $("#sidebarRiderName").textContent=riderProfile?.name||"NearKart Rider";
 $("#sidebarRiderStatus").textContent=(riderProfile?.rider_code||"Rider profile")+" · "+(riderProfile?.verification_status||"pending");
 $("#sidebarAvatar").textContent=initials(riderProfile?.name);$("#topAvatar").textContent=initials(riderProfile?.name);
 $("#homeGreeting").textContent="Good day, "+(riderProfile?.name?.split(" ")[0]||"Rider")+" 👋";
 if(document.activeElement!==$("#profileName"))$("#profileName").value=riderProfile?.name||"";if(document.activeElement!==$("#profilePhone"))$("#profilePhone").value=riderProfile?.phone||"";if(document.activeElement!==$("#profileEmail"))$("#profileEmail").value=riderProfile?.email||currentUser?.email||"";
 if(document.activeElement!==$("#profileVehicle"))$("#profileVehicle").value=riderProfile?.vehicle_type||"";if(document.activeElement!==$("#profileVehicleNumber"))$("#profileVehicleNumber").value=riderProfile?.vehicle_number||"";
 $("#profileSummaryName").textContent=riderProfile?.name||"NearKart Rider";$("#profileSummaryMeta").textContent=(riderProfile?.rider_code||"Rider ID pending")+" · "+(riderProfile?.email||currentUser?.email||"");$("#profileAvatar").textContent=initials(riderProfile?.name);
 const verified=riderProfile?.verification_status==="verified";$("#profileStatus").textContent=verified?"Verified rider":"Approval pending";$("#profileStatus").className="pill "+(verified?"green-pill":"amber-pill");
 $("#onlineToggle").disabled=!verified;$("#onlineCard").classList.toggle("is-online",!!riderProfile?.online_status);
 $("#onlineTitle").textContent=riderProfile?.online_status?"You're online":verified?"You're offline":"Shop approval required";
 $("#onlineSub").textContent=riderProfile?.online_status?"You can receive assignments from shops that approved your profile.":verified?"Go online when you're ready to receive delivery assignments.":"Request approval from a nearby shop. You can go online after the shop approves you.";
 $("#verificationBadge").textContent=verified?"Verified rider":"Approval pending";$("#verificationBadge").className="pill "+(verified?"green-pill":"amber-pill");
 $("#ratingValue").textContent=Number(riderProfile?.rating_count||0)>0?Number(riderProfile.rating).toFixed(1)+" ★":"New";
 $("#ratingCaption").textContent=Number(riderProfile?.rating_count||0)+" buyer ratings";
 $("#completedCount").textContent=String(riderProfile?.completed_deliveries||0);$("#completedStat").textContent=String(riderProfile?.completed_deliveries||0);
 $("#cancelledStat").textContent=String(riderProfile?.cancelled_deliveries||0);if(goHome)navigate("home");
}
function showPartnerCodeGate(user,message=""){
 currentUser=user;riderProfile=null;
 document.body.classList.remove("signed-in","signed-out");
 document.body.classList.add("partner-gate");
 if(refreshHandle)clearInterval(refreshHandle);refreshHandle=null;
 $$(".page").forEach(p=>p.classList.toggle("active",p.id==="page-partner-code"));
 $("#partnerCodeName").textContent=user.user_metadata?.full_name||user.user_metadata?.name||"Rider";
 $("#partnerCodeEmail").textContent=user.email||"";
 $("#partnerCodeInput").value="";
 $("#partnerCodeMessage").textContent=message||"Your seller invited this email. Enter the 4-digit code given by your seller to unlock your Rider account.";
 $("#partnerCodeInput").disabled=false;$("#partnerCodeSubmit").disabled=false;
}
async function hydrateSession(user){
 currentUser=user;
 try{
  const p=await rpc("rider_get_my_profile");
  if(!p?.registered){showPartnerCodeGate(user);return}
  riderProfile=p;
  showSignedIn();
  registerRiderPushToken();
  if(p.online_status) await updateLocation({refreshAfter:false,silent:true});
  await refreshLive(true);
  if(refreshHandle)clearInterval(refreshHandle);
  refreshHandle=setInterval(()=>{if(document.visibilityState!=="hidden"&&currentUser)refreshLive(false)},20000);
 }catch(e){
  showSignedOut("Unable to load your Rider profile. Check your internet connection and sign in again. "+(e?.message||""));
 }
}
async function refreshLive(first=false){
 if(!currentUser)return;
 try{
  const [p,shops,orders,earnings,offers]=await Promise.all([
   rpc("rider_get_my_profile"),
   rpc("rider_list_available_shops",{p_search:$("#shopSearch")?.value?.trim()||null}),
   rpc("rider_get_my_deliveries"),
   rpc("rider_get_my_earnings"),
   rpc("rider_get_my_assignment_requests")
  ]);
  riderProfile=p;shopRows=Array.isArray(shops)?shops:[];deliveryRows=Array.isArray(orders)?orders:[];riderEarnings=earnings||{};
  assignmentRequests=Array.isArray(offers)?offers:[];
  const active=deliveryRows.filter(x=>["accepted","preparing","out_for_delivery"].includes(x.status)),ids=new Set(active.map(x=>x.order_id));
  if(!first&&[...ids].some(id=>!previousActiveIds.has(id))){toast("A rider-approved delivery is now active.");$("#bellBtn").classList.add("has-update")}
  previousActiveIds=ids;showSignedIn(false);renderShops();renderDeliveries();renderHistory();startActiveRiderTracking();
  return true;
 }catch(e){toast(e.message||"Couldn't refresh live rider information.");return false}
}
function renderShops(){
 const html=shopRows.map(s=>{
  const st=s.request_status;let action;
  if(st==="approved")action='<button class="shop-action" disabled>Approved</button>';
  else if(st==="pending")action='<button class="shop-action" disabled>Request pending</button>';
  else if(st==="suspended")action='<button class="shop-action" disabled>Access suspended</button>';
  else action='<button class="shop-action" data-request-shop="'+esc(s.shop_id)+'">Request approval</button>';
  const dist=s.distance_km==null?"Distance unavailable":s.distance_km+" km away";
  const note=st==="approved"?"This shop has approved your rider profile.":st==="pending"?"Waiting for this shop to review your request.":st==="rejected"?"This shop declined the previous request.":"Request to work with this shop.";
  return '<article class="shop-card"><div class="shop-icon">🏪</div><div class="shop-info"><b>'+esc(s.name)+'</b><small class="distance">'+esc(dist)+'</small><small>'+esc(s.area||s.address||s.category||"Nearby shop")+'</small><small class="shop-request-state">'+note+'</small></div><div class="shop-actions">'+action+'</div></article>';
 }).join("");
 const empty='<div class="empty"><b>No shops found</b><p>Try another shop or area name. Active delivery shops appear here.</p></div>';
 $("#homeShops").innerHTML=html||empty;$("#requestShops").innerHTML=html||empty;
 $("#requestBadge").textContent=String(shopRows.filter(x=>!["approved","pending","suspended"].includes(x.request_status)).length);
}
function renderDeliveries(){
 const active=deliveryRows.filter(x=>["accepted","preparing","out_for_delivery"].includes(x.status));
 const offers=assignmentRequests||[];
 $("#deliveryStatus").textContent=active.length?active.length+" active":offers.length?offers.length+" new offer(s)":"Waiting for assignment";
 if(!active.length&&!offers.length){$("#lockedDelivery").classList.remove("hidden");$("#activeDelivery").classList.add("hidden");$("#activeDelivery").innerHTML="";renderRiderDeliveryMaps(active);return}
 $("#lockedDelivery").classList.add("hidden");$("#activeDelivery").classList.remove("hidden");
 const offerHtml=offers.map(o=>{
  const items=Array.isArray(o.items)?o.items:[],summary=items.length?items.map(i=>esc(i.name||i.product_name||i.title||"Item")+" × "+esc(i.quantity||i.qty||1)).join(" · "):"Order items shared after acceptance";
  return '<article class="live-delivery-card rider-offer-card"><div class="delivery-top"><span><small>DELIVERY OFFER</small><b>'+esc(o.order_id)+'</b></span><span class="pill amber-pill" data-offer-expiry="'+esc(o.expires_at)+'">Accept within 2:00</span></div><div class="route"><div class="route-point"><i class="shop-dot"></i><div><small>PICK UP FROM SHOP</small><b>'+esc(o.shop_name||"NearKart shop")+'</b><p>'+esc(o.shop_address||o.shop_area||"Pickup address")+'</p></div></div><div class="route-line"></div><div class="route-point"><i class="buyer-dot"></i><div><small>DELIVER TO BUYER</small><b>'+esc(o.customer_name||"NearKart customer")+'</b><p>'+esc(o.customer_address||o.delivery_area||"Delivery address shared after acceptance")+'</p></div></div></div><div class="order-items-summary"><b>Order items</b><p>'+summary+'</p><p><b>Estimated delivery earning: '+inr(o.earnings||o.delivery_charge||0)+'</b></p><p class="tiny muted">Offer expires: '+esc(new Date(o.expires_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'}))+'</p></div><div class="offer-actions"><button class="primary" data-accept-offer="'+esc(o.request_id)+'">Accept delivery</button><button class="secondary" data-reject-offer="'+esc(o.request_id)+'">Reject</button></div></article>';
 }).join("");
 const deliveryHtml=active.map(o=>{
  const items=Array.isArray(o.items)?o.items:[],itemText=items.length?items.map(i=>esc(i.name||i.product_name||i.title||"Item")+" × "+esc(i.quantity||i.qty||1)).join(" · "):"Confirm order items with the shop";
  const picked=o.status==="out_for_delivery";
  return '<article class="live-delivery-card"><div class="delivery-top"><span><small>ORDER REFERENCE</small><b>'+esc(o.order_id)+'</b></span><span class="pill '+(picked?"green-pill":"amber-pill")+'">'+(picked?"On the way":"Awaiting pickup")+'</span></div><div class="route"><div class="route-point"><i class="shop-dot"></i><div><small>PICK UP FROM SHOP</small><b>'+esc(o.shop_name)+'</b><p>'+esc(o.shop_address||o.shop_area||"Shop address shared by seller")+'</p><button class="text-btn" data-map="'+esc(o.shop_address||o.shop_name)+'">Navigate to shop ↗</button><p class="tiny muted">'+esc(o.shop_phone||"")+'</p></div></div><div class="route-line"></div><div class="route-point"><i class="buyer-dot"></i><div><small>DELIVER TO BUYER</small><b>'+esc(o.customer_name||"NearKart customer")+'</b><p>'+esc(o.customer_address||o.delivery_area||"Delivery address not available")+'</p><p>'+esc(o.customer_phone||"")+'</p><button class="text-btn" data-map="'+esc(o.customer_address||o.delivery_area||"")+'">Navigate to buyer ↗</button></div></div></div><div class="order-items-summary"><b>Order items</b><p>'+itemText+'</p></div>'+
  '<div class="rider-map-wrap"><div class="rider-map-heading"><b>Live delivery map</b><span class="live-indicator">● LIVE</span></div><div class="rider-live-map" data-rider-map="'+esc(o.order_id)+'"></div><div class="map-legend"><span><i class="legend-shop"></i> Shop pickup</span><span><i class="legend-rider"></i> Rider</span><span><i class="legend-buyer"></i> Buyer delivery</span></div><p class="map-note" data-map-note="'+esc(o.order_id)+'">Waiting for GPS location…</p></div>'+
  (picked?'<div class="otp-box"><label>Buyer delivery OTP</label><p>Ask the buyer for the OTP only after handing over the parcel.</p><div class="otp-row"><input data-otp-for="'+esc(o.order_id)+'" inputmode="numeric" maxlength="6" placeholder="Enter 6-digit OTP"><button class="primary" data-verify-order="'+esc(o.order_id)+'">Verify & finish</button></div><small>Five incorrect attempts are allowed. Never ask for OTP before handing over the parcel.</small></div>':'<div class="pickup-action"><p class="tiny muted">Confirm pickup only after collecting the parcel from the shop.</p><button class="primary full" data-pickup-order="'+esc(o.order_id)+'">Confirm parcel picked up</button></div>')+'</article>';
 }).join("");
 $("#activeDelivery").innerHTML=offerHtml+deliveryHtml;
 renderRiderDeliveryMaps(active);
}
const validMapCoords = (lat,lng) => lat!==null && lat!==undefined && lat!=="" && lng!==null && lng!==undefined && lng!=="" && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && Math.abs(Number(lat))<=90 && Math.abs(Number(lng))<=180;
function riderMarkerIcon(kind,label){
 return L.divIcon({className:"nk-map-marker-wrap",html:'<div class="nk-map-marker '+kind+'">'+label+'</div>',iconSize:[34,42],iconAnchor:[17,38]});
}
function renderRiderDeliveryMaps(active){
 if(!window.L)return;
 const alive=new Set(active.map(o=>String(o.order_id)));
 for(const [id,entry] of riderMaps){if(!alive.has(id)){entry.map.remove();riderMaps.delete(id);}}
 active.forEach(o=>{
  const id=String(o.order_id),el=document.querySelector('[data-rider-map="'+CSS.escape(id)+'"]');
  if(!el)return;
  const shopOk=validMapCoords(o.shop_latitude,o.shop_longitude),buyerOk=validMapCoords(o.buyer_latitude,o.buyer_longitude);
  let entry=riderMaps.get(id);
  if(entry&&entry.element!==el){entry.map.remove();riderMaps.delete(id);entry=null;}
  if(!entry){
   const center=shopOk?[Number(o.shop_latitude),Number(o.shop_longitude)]:buyerOk?[Number(o.buyer_latitude),Number(o.buyer_longitude)]:[20.5937,78.9629];
   const map=L.map(el,{zoomControl:true,scrollWheelZoom:false}).setView(center,shopOk||buyerOk?14:5);
   L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(map);
   entry={map,shop:null,buyer:null,rider:null,route:null,element:el};riderMaps.set(id,entry);
  }
  if(shopOk){
   const p=[Number(o.shop_latitude),Number(o.shop_longitude)];
   if(entry.shop)entry.shop.setLatLng(p);else entry.shop=L.marker(p,{icon:riderMarkerIcon("shop","S")}).addTo(entry.map).bindPopup("<b>Pickup · "+esc(o.shop_name||"Shop")+"</b><br>"+esc(o.shop_address||o.shop_area||""));
  }
  if(buyerOk){
   const p=[Number(o.buyer_latitude),Number(o.buyer_longitude)];
   if(entry.buyer)entry.buyer.setLatLng(p);else entry.buyer=L.marker(p,{icon:riderMarkerIcon("buyer","B")}).addTo(entry.map).bindPopup("<b>Delivery · "+esc(o.customer_name||"Buyer")+"</b><br>"+esc(o.customer_address||o.delivery_area||""));
  }
  if(shopOk&&buyerOk){
   const points=[[Number(o.shop_latitude),Number(o.shop_longitude)],[Number(o.buyer_latitude),Number(o.buyer_longitude)]];
   entry.shopPoint=points[0];entry.buyerPoint=points[1];
   drawRoadRoute(entry,points,id);
   const bounds=[...points];if(entry.rider)bounds.push(entry.rider.getLatLng());entry.map.fitBounds(bounds,{padding:[35,35],maxZoom:15});
  }else{
   const note=document.querySelector('[data-map-note="'+CSS.escape(id)+'"]');
   if(note)note.textContent=!shopOk&&!buyerOk?"Shop or buyer GPS coordinates are not saved for this order.":!shopOk?"Shop GPS coordinates are not available.":"Buyer GPS coordinates are not available.";
  }
 });
 setTimeout(()=>riderMaps.forEach(x=>x.map.invalidateSize()),120);
}
async function drawRoadRoute(entry,points,id){
 const key=points.map(p=>p.join(",")).join("|");
 if(entry.routeKey===key)return;
 entry.routeKey=key;
 try{
  const coords=points.map(p=>p[1]+","+p[0]).join(";");
  const response=await fetch("https://router.project-osrm.org/route/v1/driving/"+coords+"?overview=full&geometries=geojson");
  if(!response.ok)throw new Error("Road route unavailable");
  const data=await response.json(),route=data?.routes?.[0]?.geometry?.coordinates;
  if(entry.routeKey!==key||!Array.isArray(route)||!route.length)throw new Error("Road route unavailable");
  const latlngs=route.map(p=>[p[1],p[0]]);
  if(entry.route)entry.route.setLatLngs(latlngs);else entry.route=L.polyline(latlngs,{color:"#18c4dc",weight:5,opacity:.9}).addTo(entry.map);
  const bounds=[...latlngs];if(entry.rider)bounds.push(entry.rider.getLatLng());
  entry.map.fitBounds(bounds,{padding:[35,35],maxZoom:15});
  const note=document.querySelector('[data-map-note="'+CSS.escape(id)+'"]');if(note)note.textContent="Road route loaded · Rider GPS updates live.";
 }catch(_){
  if(entry.routeKey!==key)return;
  if(entry.route)entry.route.setLatLngs(points);else entry.route=L.polyline(points,{color:"#18c4dc",weight:4,opacity:.85,dashArray:"8 8"}).addTo(entry.map);
  const note=document.querySelector('[data-map-note="'+CSS.escape(id)+'"]');if(note)note.textContent="Road route unavailable. Showing pickup-to-delivery direction.";
 }
}
function updateRiderMapPosition(lat,lng){
 if(!validMapCoords(lat,lng)||!window.L)return;
 const p=[Number(lat),Number(lng)];
 riderMaps.forEach(entry=>{
  const firstFix=!entry.rider;
  if(entry.rider)entry.rider.setLatLng(p);
  else entry.rider=L.marker(p,{icon:riderMarkerIcon("rider","R"),zIndexOffset:1000}).addTo(entry.map).bindPopup("<b>Your live location</b>");
  if(firstFix){
   const bounds=[p];if(entry.shopPoint)bounds.push(entry.shopPoint);if(entry.buyerPoint)bounds.push(entry.buyerPoint);
   if(bounds.length>1)entry.map.fitBounds(bounds,{padding:[35,35],maxZoom:15});
  }else entry.map.panInside(p,{padding:[35,35]});
  const note=entry.element.closest(".rider-map-wrap")?.querySelector(".map-note");
  if(note)note.textContent="Your location is updating while this delivery is active.";
 });
}
async function getNativeGeolocation(){
 const platform=window.Capacitor?.getPlatform?.();
 const isNative=window.Capacitor?.isNativePlatform?.()===true||platform==="android"||platform==="ios";
 // On the ordinary website use the browser Geolocation API; the native plugin's
 // requestPermissions() method is intentionally reserved for installed apps.
 if(!isNative)return null;
 if(window.NKGeolocation)return window.NKGeolocation;
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error("Native location service is still loading. Please try again.")),7000);
  window.addEventListener("nk-geolocation-ready",()=>{clearTimeout(timer);resolve();},{once:true});
 });
 if(!window.NKGeolocation)throw new Error("Native location service could not be loaded.");
 return window.NKGeolocation;
}
function locationErrorMessage(error){
 const code=String(error?.code||"");
 if(code.includes("0003")||code==="1")return "Location permission denied. Open Android Settings → Apps → NearKart Rider → Permissions → Location and allow access.";
 if(code.includes("0007")||code.includes("0009")||code.includes("0017"))return "Phone location/GPS is turned off. Turn on Location from Quick Settings and try again.";
 if(code.includes("0010")||code==="3")return "GPS is taking too long. Move near a window or open area and retry.";
 return error?.message||"Unable to get GPS location. Check permission and phone Location settings.";
}
async function requestLocationAccess(){
 const nativeGeo=await getNativeGeolocation();
 if(nativeGeo){
  let permission=await nativeGeo.checkPermissions();
  if(permission.location!=="granted"&&permission.coarseLocation!=="granted"){
   permission=await nativeGeo.requestPermissions({permissions:["location"]});
  }
  if(permission.location!=="granted"&&permission.coarseLocation!=="granted"){
   throw new Error("Location permission is not allowed. Open Android Settings → Apps → NearKart Rider → Permissions → Location and select Allow while using the app.");
  }
  return {native:true,api:nativeGeo};
 }
 if(!navigator.geolocation)throw new Error("Location is not supported on this device.");
 return {native:false,api:navigator.geolocation};
}
async function getRiderPosition(){
 const provider=await requestLocationAccess();
 if(provider.native){
  try{return await provider.api.getCurrentPosition({enableHighAccuracy:true,timeout:20000,maximumAge:10000});}
  catch(error){throw new Error(locationErrorMessage(error));}
 }
 return await new Promise((resolve,reject)=>provider.api.getCurrentPosition(resolve,error=>reject(new Error(locationErrorMessage(error))),{enableHighAccuracy:true,timeout:20000,maximumAge:10000}));
}
async function startActiveRiderTracking(){
 const active=deliveryRows.some(o=>["accepted","preparing","out_for_delivery"].includes(o.status));
 const shouldTrack=!!currentUser&&(!!riderProfile?.online_status||active);
 if(!shouldTrack){stopActiveRiderTracking();return;}
 if(riderLocationHeartbeatTimer===null){
  riderLocationHeartbeatTimer=setInterval(async()=>{
   if(document.visibilityState!=="visible"||!currentUser||!riderProfile?.online_status)return;
   try{const pos=await getRiderPosition();await handleRiderPosition(pos);}
   catch(error){const note=document.querySelector(".rider-map-wrap .map-note");if(note)note.textContent=locationErrorMessage(error);}
  },60000);
 }
 if(riderLocationWatchId!==null)return;
 try{
  const provider=await requestLocationAccess();
  if(provider.native){
   riderLocationProvider="native";
   riderLocationWatchId=await provider.api.watchPosition({enableHighAccuracy:true,maximumAge:5000,timeout:15000},(pos,error)=>{
    if(error){const note=document.querySelector(".rider-map-wrap .map-note");if(note)note.textContent=locationErrorMessage(error);return;}
    if(pos)handleRiderPosition(pos);
   });
  }else{
   riderLocationProvider="web";
   riderLocationWatchId=provider.api.watchPosition(pos=>handleRiderPosition(pos),err=>{
    const note=document.querySelector(".rider-map-wrap .map-note");if(note)note.textContent=locationErrorMessage(err);
   },{enableHighAccuracy:true,maximumAge:5000,timeout:15000});
  }
 }catch(error){
  const note=document.querySelector(".rider-map-wrap .map-note");
  if(note)note.textContent=locationErrorMessage(error);
  else toast(locationErrorMessage(error));
 }
}
async function handleRiderPosition(pos){
 if(!pos?.coords)return;
 const lat=pos.coords.latitude,lng=pos.coords.longitude;
 updateRiderMapPosition(lat,lng);
 const now=Date.now();
 const moved=!lastUploadedCoords||Math.hypot((lat-lastUploadedCoords.lat)*111000,(lng-lastUploadedCoords.lng)*111000*Math.cos(lat*Math.PI/180))>=25;
 const heartbeatDue=now-lastLocationUploadAt>=60000;
 if(now-lastLocationUploadAt<15000||(!moved&&!heartbeatDue))return;
 lastLocationUploadAt=now;
 try{await rpc("rider_update_location",{p_latitude:lat,p_longitude:lng});lastUploadedCoords={lat,lng};}
 catch(e){const note=document.querySelector(".rider-map-wrap .map-note");if(note)note.textContent="GPS is active, but server sync failed. "+(e.message||"");}
}
function stopActiveRiderTracking(){
 if(riderLocationHeartbeatTimer!==null){clearInterval(riderLocationHeartbeatTimer);riderLocationHeartbeatTimer=null;}
 if(riderLocationWatchId!==null){
  if(riderLocationProvider==="native"&&window.NKGeolocation)window.NKGeolocation.clearWatch({id:riderLocationWatchId}).catch(()=>{});
  else if(riderLocationProvider==="web"&&navigator.geolocation)navigator.geolocation.clearWatch(riderLocationWatchId);
  riderLocationWatchId=null;riderLocationProvider=null;
 }
 riderMaps.forEach(entry=>{if(entry.rider){entry.map.removeLayer(entry.rider);entry.rider=null;}});
}
function renderHistory(){
 const completed=deliveryRows.filter(x=>x.status==="delivered");
 const cancelledCount=Number(riderProfile?.cancelled_deliveries||0);
 $("#completedCount").textContent=String(riderEarnings?.completed_deliveries??completed.length);
 $("#completedStat").textContent=String(completed.length);
 $("#cancelledStat").textContent=String(cancelledCount);
 $("#earningsTotal").textContent=inr(riderEarnings?.total_earned);
 $("#earningsNote").textContent="100% of the buyer's delivery charge goes to you. NearKart commission: ₹0. Completed deliveries: "+String(riderEarnings?.completed_deliveries??completed.length)+".";
 $("#earningsPreview").textContent=inr(riderEarnings?.today_earned);
 $("#todayEarnings").textContent=inr(riderEarnings?.today_earned);
 $("#weekEarnings").textContent=inr(riderEarnings?.week_earned);
 $("#monthEarnings").textContent=inr(riderEarnings?.month_earned);
 const rows=Array.isArray(riderEarnings?.history)?riderEarnings.history:[];
 const html=rows.map(o=>'<article class="history-row"><div><b>'+esc(o.shop_name||"NearKart shop")+'</b><small>Order '+esc(o.order_id)+' · '+esc(new Date(o.earned_at).toLocaleString("en-IN"))+' · Delivery charge '+inr(o.delivery_charge)+'</small></div><span class="earning-amount">+'+inr(o.rider_earning)+'</span></article>').join("");
 $("#historyList").innerHTML=html||'<div class="empty">▤<b>No completed deliveries yet</b><p>Your OTP-verified delivery earnings will appear here.</p></div>';
}
function setAuthMode(mode){
 const reg=mode==="register";
 $("#termsField").classList.toggle("hidden",!reg);$("#forgotPasswordBtn").classList.toggle("hidden",reg);$$("[data-auth]").forEach(x=>x.classList.toggle("active",x.dataset.auth===mode));
 ["nameField","phoneField","vehicleField","vehicleNumberField"].forEach(id=>$("#"+id).classList.toggle("hidden",!reg));
 $("#authSubmit").textContent=reg?"Create rider account":"Sign in securely";$("#authPassword").autocomplete=reg?"new-password":"current-password";
}

function showAuthLoginView(message=""){
 $("#authForm").classList.remove("hidden");$(".auth-tabs").classList.remove("hidden");
 ["forgotPanel","recoveryPanel","termsPanel"].forEach(id=>$("#"+id).classList.add("hidden"));
 $("#authMessage").classList.remove("hidden");if(message)$("#authMessage").textContent=message;
}
function showPasswordRecovery(){
 recoveryMode=true;currentUser=null;
 document.body.classList.remove("signed-in","signed-out","partner-gate");
 document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id==="page-auth"));
 $("#authForm").classList.add("hidden");$(".auth-tabs").classList.add("hidden");
 ["forgotPanel","termsPanel"].forEach(id=>$("#"+id).classList.add("hidden"));
 $("#recoveryPanel").classList.remove("hidden");$("#authMessage").classList.add("hidden");
 $("#recoveryPassword").value="";$("#recoveryConfirm").value="";
 $("#recoveryMessage").textContent="Choose a new password for your NearKart Rider account.";
}
async function requestRiderPasswordReset(){
 const email=$("#forgotEmail").value.trim().toLowerCase();
 if(!email||!email.includes("@"))throw new Error("Enter the registered email address.");
 const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:"com.nearkart.rider://auth/callback"});
 if(error)throw error;
 $("#forgotMessage").textContent="If an account exists for this email, a password reset link has been sent. Open it on this device to set a new password.";
 toast("Password reset email sent. Check your inbox.");
}
async function saveRiderNewPassword(){
 const password=$("#recoveryPassword").value,confirm=$("#recoveryConfirm").value;
 if(password.length<8)throw new Error("Use at least 8 characters for your new password.");
 if(password!==confirm)throw new Error("The passwords do not match.");
 const {error}=await db.auth.updateUser({password});
 if(error)throw error;
 recoveryMode=false;await db.auth.signOut();
 showAuthLoginView("Password updated successfully. Please sign in with your new password.");
 setAuthMode("login");$("#authPassword").value="";
 toast("Password updated successfully.");
}

async function handleAuth(e){
 e.preventDefault();if(!db)return toast("Supabase connection unavailable.");
 const mode=$("[data-auth].active")?.dataset.auth||"login",email=$("#authEmail").value.trim().toLowerCase(),password=$("#authPassword").value,button=$("#authSubmit");
 button.disabled=true;button.textContent="Please wait…";$("#authMessage").textContent="";
 try{
  if(mode==="register"){
   const name=$("#authName").value.trim(),phone=$("#authPhone").value.trim(),vehicle=$("#authVehicle").value,vehicleNumber=$("#authVehicleNumber").value.trim();
   if(name.length<2)throw new Error("Enter your full name.");if(!phone)throw new Error("Enter your mobile number.");if(!vehicle)throw new Error("Select your vehicle type.");if(!$("#termsAccepted").checked)throw new Error("Please accept the Rider Terms & Conditions to continue.");
   const {data,error}=await db.auth.signUp({email,password,options:{emailRedirectTo:"com.nearkart.rider://auth/callback",data:{role:"rider",full_name:name,phone,vehicle_type:vehicle,vehicle_number:vehicleNumber}}});
   if(error)throw error;
   if(!data.session){$("#authMessage").textContent="Account created. Check your email and verify it, then return here to sign in.";toast("Email verification required.");return}
   await hydrateSession(data.user);
  }else{
   const {data,error}=await db.auth.signInWithPassword({email,password});if(error)throw error;await hydrateSession(data.user);
  }
 }catch(error){$("#authMessage").textContent=error.message||"Unable to sign in. Please try again.";toast(error.message||"Authentication failed.")}
 finally{button.disabled=false;button.textContent=mode==="register"?"Create rider account":"Sign in securely"}
}
async function updateLocation(options={}){
 const {refreshAfter=true,silent=false}=options;
 if(!currentUser){if(!silent)toast("Please sign in first.");return false;}
 const button=$("#locBtn"),oldLabel=$("#areaLabel")?.textContent||"Location not shared";
 if(button){button.disabled=true;button.textContent="Locating…";}
 $("#areaLabel").textContent="Getting GPS location…";
 try{
  const pos=await getRiderPosition();
  await rpc("rider_update_location",{p_latitude:pos.coords.latitude,p_longitude:pos.coords.longitude});
  $("#areaLabel").textContent="GPS location updated";
  if(!silent)toast("Your GPS location has been updated.");
  if(refreshAfter)await refreshLive(false);
  return true;
 }catch(error){
  const message=locationErrorMessage(error);
  $("#areaLabel").textContent=message.includes("permission")?"Location permission needed":message.includes("GPS")?"Turn on phone Location":"Location unavailable";
  if(!silent)toast(message);
  return false;
 }finally{
  if(button){button.disabled=false;button.textContent="Update";}
 }
}
async function refreshNearbyShops(){
 const button=$("#refreshShops");
 if(!currentUser){toast("Please sign in first.");return;}
 if(button){button.disabled=true;button.textContent="Refreshing…";}
 try{
  // Refresh GPS first so the nearby-shop distance query uses the latest saved rider coordinates.
  const locationUpdated=await updateLocation({refreshAfter:false,silent:true});
  const dataUpdated=await refreshLive(false);
  if(!dataUpdated)throw new Error("Shop data could not be loaded. Check your internet connection and retry.");
  toast(locationUpdated?"Nearby shops and GPS location refreshed.":"Shops refreshed, but GPS is unavailable. Allow Rider location permission to calculate nearby distances.");
 }catch(error){toast(error.message||"Could not refresh nearby shops.");}
 finally{if(button){button.disabled=false;button.textContent="Refresh";}}
}

// A single resume path handles both browser tab visibility and native Android resume.
let riderResumePromise=null;
async function handleRiderResume(){
 if(!currentUser||document.visibilityState==="hidden")return;
 if(riderResumePromise)return riderResumePromise;
 riderResumePromise=(async()=>{
  // Refresh server state first so online/active-delivery status is current.
  const refreshed=await refreshLive(false);
  if(!refreshed)return;
  const hasActiveDelivery=deliveryRows.some(o=>["accepted","preparing","out_for_delivery"].includes(o.status));
  if(riderProfile?.online_status||hasActiveDelivery){
   await updateLocation({refreshAfter:false,silent:true});
   // Re-query after GPS sync so nearby distances and map data use the fresh point.
   await refreshLive(false);
  }
  setTimeout(()=>riderMaps.forEach(entry=>entry.map.invalidateSize()),250);
 })().finally(()=>{riderResumePromise=null;});
 return riderResumePromise;
}
document.addEventListener("visibilitychange",()=>{
 if(document.visibilityState==="visible")handleRiderResume();
});
$("#menuBtn").addEventListener("click",()=>$(".sidebar").classList.toggle("open"));
$("#todayLabel").textContent=new Intl.DateTimeFormat("en-IN",{weekday:"short",day:"numeric",month:"short"}).format(new Date()).toUpperCase();
$("#authForm").addEventListener("submit",handleAuth);
$("#forgotPasswordBtn").addEventListener("click",()=>{$("#authForm").classList.add("hidden");$(".auth-tabs").classList.add("hidden");$("#termsPanel").classList.add("hidden");$("#forgotPanel").classList.remove("hidden");$("#forgotEmail").value=$("#authEmail").value.trim();$("#forgotMessage").textContent="";});
$("#forgotBackBtn").addEventListener("click",showAuthLoginView);
$("#forgotSubmit").addEventListener("click",async()=>{const b=$("#forgotSubmit");b.disabled=true;b.textContent="Sending…";try{await requestRiderPasswordReset()}catch(e){$("#forgotMessage").textContent=e.message||"Unable to send reset email."}finally{b.disabled=false;b.textContent="Send reset link";}});
$("#termsLink").addEventListener("click",()=>{$("#authForm").classList.add("hidden");$(".auth-tabs").classList.add("hidden");$("#forgotPanel").classList.add("hidden");$("#termsPanel").classList.remove("hidden");});
$("#termsBackBtn").addEventListener("click",showAuthLoginView);
$("#recoverySubmit").addEventListener("click",async()=>{const b=$("#recoverySubmit");b.disabled=true;b.textContent="Updating…";try{await saveRiderNewPassword()}catch(e){$("#recoveryMessage").textContent=e.message||"Unable to update password."}finally{b.disabled=false;b.textContent="Update password";}});$$("[data-auth]").forEach(b=>b.addEventListener("click",()=>setAuthMode(b.dataset.auth)));$("#passwordToggle").addEventListener("click",()=>{const input=$("#authPassword"),toggle=$("#passwordToggle"),visible=input.type==="password";input.type=visible?"text":"password";toggle.textContent=visible?"Hide":"Show";toggle.setAttribute("aria-label",visible?"Hide password":"Show password");toggle.setAttribute("aria-pressed",String(visible));});
$("#onlineToggle").addEventListener("click",async()=>{
 if(!currentUser||!riderProfile)return toast("Sign in first.");
 try{
  const next=!riderProfile.online_status;
  if(next){
   const locationUpdated=await updateLocation({refreshAfter:false,silent:true});
   if(!locationUpdated)throw new Error("GPS location is required before going online. Allow location permission and try again.");
  }
  await rpc("rider_set_online_status",{p_online:next});
  riderProfile.online_status=next;
  showSignedIn(false);
  await refreshLive(false);
  toast(next?"You are online and your GPS location is updated.":"You are now offline.");
 }
 catch(e){toast(e.message||"Unable to change availability.")}
});
$("#locBtn").addEventListener("click",updateLocation);
$("#refreshShops").addEventListener("click",refreshNearbyShops);
$("#bellBtn").addEventListener("click",async()=>{$("#bellBtn").classList.remove("has-update");await refreshLive(false);toast("Your delivery assignments are up to date.")});
$("#modalClose").addEventListener("click",closeModal);$("#modalOk").addEventListener("click",closeModal);
$("#modal").addEventListener("click",e=>{if(e.target.id==="modal")closeModal()});
$("#signOutBtn").addEventListener("click",async()=>{if(db)await db.auth.signOut();showSignedOut("You have signed out securely.")});
$("#shopSearch").addEventListener("input",()=>{clearTimeout(shopSearchTimer);shopSearchTimer=setTimeout(()=>refreshLive(false),350)});
document.addEventListener("click",async e=>{
 const nav=e.target.closest(".nav[data-page],.mobile-tab[data-page],[data-goto]");
 if(nav){navigate(nav.dataset.page||nav.dataset.goto);if((nav.dataset.page||nav.dataset.goto)==="delivery")setTimeout(()=>riderMaps.forEach(x=>x.map.invalidateSize()),180);return}
 const req=e.target.closest("[data-request-shop]");
 if(req){req.disabled=true;try{const r=await rpc("rider_request_shop_approval",{p_shop_id:req.dataset.requestShop});toast(r.status==="approved"?"This shop has already approved you.":"Rider request sent to the shop.");await refreshLive(false)}catch(err){req.disabled=false;toast(err.message||"Could not send shop request.")}return}
 const acceptOffer=e.target.closest("[data-accept-offer]");
 if(acceptOffer){acceptOffer.disabled=true;try{const r=await rpc("rider_respond_delivery_request",{p_request_id:acceptOffer.dataset.acceptOffer,p_decision:"accept"});if(!r?.success)throw new Error("Could not accept this delivery.");toast("Delivery accepted. Pickup, delivery and live GPS are now on your map.");await refreshLive(false)}catch(err){acceptOffer.disabled=false;toast(err.message||"Could not accept delivery.")}return}
 const rejectOffer=e.target.closest("[data-reject-offer]");
 if(rejectOffer){rejectOffer.disabled=true;try{await rpc("rider_respond_delivery_request",{p_request_id:rejectOffer.dataset.rejectOffer,p_decision:"reject"});toast("Delivery request rejected. The seller can choose another rider.");await refreshLive(false)}catch(err){rejectOffer.disabled=false;toast(err.message||"Could not reject delivery.")}return}
 const pickup=e.target.closest("[data-pickup-order]");
 if(pickup){pickup.disabled=true;try{await rpc("rider_mark_picked_up",{p_order_id:pickup.dataset.pickupOrder});toast("Pickup confirmed. Ask the buyer for OTP after delivery.");await refreshLive(false)}catch(err){pickup.disabled=false;toast(err.message||"Pickup could not be confirmed.")}return}
 const verify=e.target.closest("[data-verify-order]");
 if(verify){const id=verify.dataset.verifyOrder,input=document.querySelector('[data-otp-for="'+CSS.escape(id)+'"]'),otp=input?.value.trim()||"";verify.disabled=true;
  try{const r=await rpc("rider_verify_delivery_otp",{p_order_id:id,p_otp:otp});if(!r?.success)throw new Error(r?.message||"OTP verification failed.");toast("Delivery completed and verified.");await refreshLive(false)}
  catch(err){verify.disabled=false;toast(err.message||"OTP verification failed.")}return}
 const map=e.target.closest("[data-map]");if(map){const q=encodeURIComponent(map.dataset.map||"");if(q)window.open("https://www.google.com/maps/search/?api=1&query="+q,"_blank","noopener")}
});
$("#partnerCodeForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!currentUser)return;
 const code=$("#partnerCodeInput").value.trim(),button=$("#partnerCodeSubmit");
 if(!/^\d{4}$/.test(code)){ $("#partnerCodeMessage").textContent="Enter the 4-digit code from your seller.";return; }
 button.disabled=true;button.textContent="Verifying…";$("#partnerCodeMessage").textContent="";
 try{
  const result=await rpc("rider_complete_delivery_partner_invite",{p_code:code});
  if(!result?.success){
   $("#partnerCodeMessage").textContent=result?.message||"Partner code verification failed.";
   if(result?.blocked){button.disabled=true;$("#partnerCodeInput").disabled=true;}
   else button.disabled=false;
   return;
  }
  const p=await rpc("rider_get_my_profile");
  if(!p?.registered)throw new Error("Partner code verified, but Rider profile could not be loaded. Please sign in again.");
  riderProfile=p;document.body.classList.remove("partner-gate");showSignedIn();registerRiderPushToken();await refreshLive(true);
  if(refreshHandle)clearInterval(refreshHandle);
  refreshHandle=setInterval(()=>{if(document.visibilityState!=="hidden"&&currentUser)refreshLive(false)},20000);
 }catch(err){$("#partnerCodeMessage").textContent=err.message||"Verification failed. Please try again.";button.disabled=false;}
 finally{button.textContent=button.disabled?"Locked for 24 hours":"Verify Partner Code";}
});
$("#partnerSignOutBtn").addEventListener("click",async()=>{if(db)await db.auth.signOut();showSignedOut("You have signed out securely.")});
$("#profileForm").addEventListener("submit",async e=>{
 e.preventDefault();if(!currentUser)return;const b=$("#saveProfile");b.disabled=true;
 try{await rpc("rider_register_profile",{p_name:$("#profileName").value.trim(),p_phone:$("#profilePhone").value.trim(),p_vehicle_type:$("#profileVehicle").value||null,p_vehicle_number:$("#profileVehicleNumber").value.trim()||null});riderProfile=await rpc("rider_get_my_profile");showSignedIn(false);toast("Rider profile updated.")}
 catch(err){$("#profileMsg").textContent=err.message||"Profile update failed."}finally{b.disabled=false}
});
// Support actions are native mailto:/tel: links in the Rider support screen.
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal()});
// Native appStateChange is emitted by @capacitor/app when Android returns to foreground.
if(window.NKApp?.addListener){
 window.NKApp.addListener("appStateChange",({isActive})=>{
  if(isActive)handleRiderResume();
 }).catch(error=>console.warn("Rider resume listener could not be registered:",error?.message||error));
}
if(!db){$("#authMessage").textContent="Unable to load secure sign-in. Check your internet connection and reopen the app."}
else{
 db.auth.onAuthStateChange(event=>{if(event==="PASSWORD_RECOVERY"){showPasswordRecovery();return}if(event==="SIGNED_OUT"&&!recoveryMode)showSignedOut()});
 db.auth.getSession().then(({data,error})=>{if(error)showSignedOut(error.message);else if(data.session?.user)hydrateSession(data.session.user);else showSignedOut()});
}
setAuthMode("login");



// Handle Supabase email-confirmation deep links delivered by the native Android app.
window.handleRiderAuthUrl = async function(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const params = new URLSearchParams(parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.search.slice(1));
    const authType = params.get("type") || new URLSearchParams(parsed.search.slice(1)).get("type");
    const errorCode = params.get('error_description') || params.get('error');
    if (errorCode) throw new Error(errorCode.replace(/\+/g, ' '));
    const code = params.get('code');
    let data;
    if (code) {
      const result = await db.auth.exchangeCodeForSession(code);
      if (result.error) throw result.error;
      data = result.data;
    } else {
      const access_token = params.get('access_token');
      const refresh_token = params.get('refresh_token');
      if (!access_token || !refresh_token) return;
      const result = await db.auth.setSession({ access_token, refresh_token });
      if (result.error) throw result.error;
      data = result.data;
    }
    if (data?.user && (authType === "recovery" || recoveryMode)) {
      showPasswordRecovery();
      toast("Verify your new password to finish recovery.");
      return;
    }
    if (data?.user) {
      // Email confirmation should verify the address, then require a normal sign-in.
      // Clear the temporary confirmation session so the rider lands on the Login tab.
      await db.auth.signOut();
      showSignedOut('Email verified successfully. Please sign in with your email and password.');
      setAuthMode('login');
      $('#authEmail').value = data.user.email || '';
      $('#authPassword').value = '';
      toast('Email verified. Please sign in.');
      return;
    }
    showSignedOut('Email verified. Please sign in with your email and password.');
    setAuthMode('login');
    toast('Email verified. Please sign in.');
  } catch (error) {
    showSignedOut(error.message || 'Email confirmation could not be completed. Please sign in again.');
  }
};
