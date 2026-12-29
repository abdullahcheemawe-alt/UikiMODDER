"use strict";

import {
    initializeApp,
    getApps,
    getApp
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js";

import {
    getAuth,
    onAuthStateChanged,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    updateProfile,
    deleteUser,
    signOut
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";

import {
    getFirestore,
    collection,
    getDocs,
    addDoc,
    setDoc,
    serverTimestamp,
    doc,
    getDoc,
    updateDoc,
    deleteDoc,
    onSnapshot,
    query,
    orderBy,
    limit,
    runTransaction,
    where
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

import { supabase, SUPABASE_PUBLISHABLE_KEY } from "./supabase.js?v=3";


const firebaseConfig = {
    apiKey: "AIzaSyCEaZ4ik3gcMScg23FVS99OLKxUnB8LHsY",
    authDomain: "uikimodder-65617.firebaseapp.com",
    projectId: "uikimodder-65617",
    storageBucket: "uikimodder-65617.firebasestorage.app",
    messagingSenderId: "597231043468",
    appId: "1:597231043468:web:380a56d46e741cd45b8ca9"
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
let pendingGameRecord = null;
let supportPostsUnsubscribe = null;
let supportReplyUnsubscribers = [];
let supportRepliesByPost = {};
let currentUserIsAdmin = false;
let currentUserIsCreator = false;
let dmInboxUnsubscribe = null;
let dmConversationUnsubscribe = null;
let dmMessagesUnsubscribe = null;
let dmActiveConversationId = null;
let dmConversations = [];
let dmPublicMessagesUnsubscribe = null;
let activeSupportMode = "private";
let userChatsInboxUnsubscribe = null;
let userChatMessagesUnsubscribe = null;
let activeUserConversationId = null;
let activeUserChatPeer = null;
let universalSearchTimer = null;
let currentCoinBalance=0, walletTransactions=[], walletBusy=false, walletHasLoaded=false;
let coinHistoryExpanded = false;
const COIN_HISTORY_RECENT_LIMIT = 3;
const walletCacheKey=(uid)=>"uiki_coin_wallet_"+uid;
function restoreCoinWalletCache(user){
    walletHasLoaded=false;
    if(!user){currentCoinBalance=0;walletTransactions=[];renderCoinBalance();return;}
    try{
        const cached=localStorage.getItem(walletCacheKey(user.uid));
        if(cached){
            const data=JSON.parse(cached);
            currentCoinBalance=Math.max(0,Number(data.balance)||0);
            walletTransactions=Array.isArray(data.transactions)?data.transactions:[];
            walletHasLoaded=true;
        }else{currentCoinBalance=0;walletTransactions=[];}
    }catch{currentCoinBalance=0;walletTransactions=[];}
    renderCoinBalance();
}

window.firebaseApp = app;
window.firebaseAuth = auth;
window.firebaseDB = db;

window.supabaseClient = supabase;

const $ = (selector) => document.querySelector(selector);
let uikiDialogQueue=[],uikiDialogBusy=false;
function uikiDialog(o={}){return new Promise(resolve=>{uikiDialogQueue.push({o,resolve});renderUikiDialog();});}
function renderUikiDialog(){if(uikiDialogBusy||!uikiDialogQueue.length)return;uikiDialogBusy=true;const {o,resolve}=uikiDialogQueue.shift();let r=document.getElementById("uikiPremiumDialog");if(!r){r=document.createElement("div");r.id="uikiPremiumDialog";r.className="uiki-dialog-backdrop";document.body.appendChild(r);}const t=o.type||"info",p=t==="prompt",c=t==="confirm";const title=o.title||(t==="success"?"Completed":t==="error"?"Something went wrong":c?"Please confirm":p?"Enter details":"UIKIMODDER");const icon=t==="success"?"✓":t==="error"||t==="warning"||c?"!":p?"✎":"✦";const field=p?'<input class="uiki-dialog-input" id="uikiDialogInput" maxlength="180" value="'+escapeHTML(o.value||"")+'">':"";r.innerHTML='<section class="uiki-dialog-card" role="dialog" aria-modal="true"><div class="uiki-dialog-orb uiki-dialog-'+t+'">'+icon+'</div><div class="uiki-dialog-kicker">UIKIMODDER • SYSTEM MESSAGE</div><h2>'+escapeHTML(title)+'</h2><p class="uiki-dialog-message">'+escapeHTML(o.message||"")+'</p>'+field+'<div class="uiki-dialog-actions">'+(c||p?'<button class="uiki-dialog-btn uiki-dialog-secondary" data-cancel>Cancel</button>':"")+'<button class="uiki-dialog-btn uiki-dialog-primary" data-ok>'+(c?"Continue":p?"Save":"OK")+'</button></div></section>';r.classList.add("is-visible");const done=v=>{r.classList.remove("is-visible");r.replaceChildren();uikiDialogBusy=false;resolve(v);queueMicrotask(renderUikiDialog);};r.querySelector("[data-ok]")?.addEventListener("click",()=>done(p?(r.querySelector("#uikiDialogInput")?.value??null):true));r.querySelector("[data-cancel]")?.addEventListener("click",()=>done(null));if(p){const f=r.querySelector("#uikiDialogInput");f?.focus();f?.addEventListener("keydown",e=>{if(e.key==="Enter")r.querySelector("[data-ok]")?.click();});}}
function uiNotice(m){return uikiDialog({message:String(m??"")});}
function uiConfirm(m,title="Please confirm"){return uikiDialog({type:"confirm",title,message:String(m??"")});}
function uiPrompt(m,value="",title="Enter details"){return uikiDialog({type:"prompt",title,message:String(m??""),value:String(value??"")});}



async function coinApi(action,payload={}){const user=auth.currentUser;if(!user)throw new Error("Please sign in to use Coins.");const token=await user.getIdToken();const {data,error}=await supabase.functions.invoke("create-game-upload",{body:{action,...payload},headers:{Authorization:"Bearer "+token}});if(error){let msg=error.message||"Coin service failed.";try{const r=error.context;if(r?.clone){const j=await r.clone().json();msg=j?.error||j?.message||msg;}}catch{}throw new Error(msg);}if(!data?.ok)throw new Error(data?.error||"Coin service failed.");return data;}
function renderCoinBalance(){
    const display=walletHasLoaded?currentCoinBalance.toLocaleString():"—";
    ["#coinBalance","#coinBalanceSmall","#coinBalanceTop","#profileCoinBalance"].forEach(s=>{
        const e=$(s);if(e)e.textContent=display;
    });
    const el=$("#coinHistory");
    if(!el)return;

    const sortedTransactions=[...walletTransactions].sort((a,b)=>(Date.parse(b.created_at||"")||0)-(Date.parse(a.created_at||"")||0));
    const visibleTransactions=coinHistoryExpanded?sortedTransactions:sortedTransactions.slice(0,COIN_HISTORY_RECENT_LIMIT);
    const rows=visibleTransactions.map(x=>{
        const plus=Number(x.amount)>0;
        return '<div class="coin-history-row"><span class="coin-history-symbol">'+(plus?'+':'−')+'</span><span class="coin-history-copy"><strong>'+escapeHTML(x.description||"Coin activity")+'</strong><small>'+escapeHTML(x.created_at?new Date(x.created_at).toLocaleDateString():"")+'</small></span><b class="'+(plus?'is-positive':'is-negative')+'">'+(plus?'+':'')+Number(x.amount).toLocaleString()+'</b></div>';
    }).join("");
    const toggle=sortedTransactions.length>0
        ? '<button class="coin-history-toggle" type="button" aria-expanded="'+(coinHistoryExpanded?'true':'false')+'">'+(coinHistoryExpanded?'LESS':'MORE')+'</button>'
        : '';
    el.innerHTML=sortedTransactions.length?rows+toggle:'<div class="coin-history-empty">'+(walletHasLoaded?'Your coin activity will appear here.':'Your wallet is ready.')+'</div>';
    const toggleButton=el.querySelector(".coin-history-toggle");
    if(toggleButton)toggleButton.addEventListener("click",()=>{
        coinHistoryExpanded=!coinHistoryExpanded;
        renderCoinBalance();
    });
}
async function refreshCoinWallet(){
    const user=auth.currentUser;
    if(!user||walletBusy)return;
    walletBusy=true;
    try{
        const r=await coinApi("wallet");
        if(auth.currentUser?.uid!==user.uid)return;
        currentCoinBalance=Math.max(0,Number(r.balance)||0);
        walletTransactions=Array.isArray(r.transactions)?r.transactions:[];
        walletHasLoaded=true;
        try{localStorage.setItem(walletCacheKey(user.uid),JSON.stringify({balance:currentCoinBalance,transactions:walletTransactions}));}catch{}
        renderCoinBalance();
    }catch(e){
        console.error("Wallet refresh:",e);
        const el=$("#coinHistory");
        if(el&&!walletHasLoaded)el.textContent="Wallet will retry when opened.";
    }finally{walletBusy=false;}
}
async function redeemGiftCode(){
    const input=$("#giftRedeemCode"), button=$("#giftRedeemBtn"), status=$("#giftRedeemStatus");
    const code=String(input?.value||"").trim();
    if(!code){if(status)status.textContent="Enter your gift code.";return;}
    if(button){button.disabled=true;button.textContent="VERIFYING...";}
    if(status){status.textContent="Checking gift code...";status.classList.remove("is-error","is-success");}
    try{
        const result=await coinApi("gift_redeem",{code});
        currentCoinBalance=Number(result.balance)||0;
        walletTransactions=Array.isArray(result.transactions)?result.transactions:walletTransactions;
        walletHasLoaded=true;
        try{localStorage.setItem(walletCacheKey(auth.currentUser.uid),JSON.stringify({balance:currentCoinBalance,transactions:walletTransactions}));}catch{}
        renderCoinBalance();
        if(input)input.value="";
        if(status){status.textContent=(result.coinsAdded||0).toLocaleString()+" coins added successfully!";status.classList.add("is-success");}
    }catch(error){
        const message=String(error?.message||"");
        const displayMessage=/already used|gift code is invalid|invalid gift code|unexpected authorization error/i.test(message)
            ? "Code Invalid"
            : (message||"Gift code could not be redeemed.");
        if(status){status.textContent=displayMessage;status.classList.add("is-error");}
    }finally{if(button){button.disabled=false;button.textContent="REDEEM COINS";}}
}
async function createGiftCode(){
    const label=String($("#giftAdminLabel")?.value||"").trim();
    const code=String($("#giftAdminCode")?.value||"").trim();
    const coinAmount=Number($("#giftAdminCoins")?.value);
    const expiryValue=$("#giftAdminExpiry")?.value;
    const status=$("#giftAdminStatus"),button=$("#giftCreateBtn"),resultBox=$("#giftCreatedResult");
    if(!label||!code||!expiryValue||!Number.isSafeInteger(coinAmount)||coinAmount<1||coinAmount>1000000){
        if(status){status.textContent="Complete all fields and enter a valid coin amount.";status.classList.add("is-error");}
        return;
    }
    if(button){button.disabled=true;button.textContent="CREATING...";}
    if(status){status.textContent="";status.classList.remove("is-error","is-success");}
    resultBox?.classList.add("hidden");
    try{
        const expiresAt=new Date(expiryValue);
        const created=await coinApi("gift_create",{label,code,coinAmount,expiresAt:expiresAt.toISOString()});
        if(resultBox){
            resultBox.innerHTML='<strong>Gift created successfully</strong><span>'+escapeHTML(created.label)+' · '+Number(created.coinAmount).toLocaleString()+' coins</span><code>'+escapeHTML(code)+'</code><small>Expires: '+escapeHTML(new Date(created.expiresAt).toLocaleString())+'</small><button type="button" id="giftCopyCreatedCode">COPY GIFT CODE</button>';
            resultBox.classList.remove("hidden");
            $("#giftCopyCreatedCode")?.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(code);$("#giftCopyCreatedCode").textContent="COPIED";}catch{$("#giftCopyCreatedCode").textContent="COPY NOT AVAILABLE";}});
        }
        if(status){status.textContent="Gift code created. Share it with users.";status.classList.add("is-success");}
        $("#giftAdminCode").value="";
    }catch(error){
        if(status){status.textContent=error.message||"Gift code could not be created.";status.classList.add("is-error");}
    }finally{if(button){button.disabled=false;button.textContent="CREATE SUPER GIFT";}}
}
function showCoins(){if(!auth.currentUser)return openAuthModal("signin");hideMainViews();$("#coinsSection")?.classList.remove("hidden");$("#bottomNav")?.classList.remove("hidden");setActiveBottomTab("coins");refreshCoinWallet();window.scrollTo({top:0,behavior:"smooth"});}
async function handleItemDownload(event){
    event.preventDefault();
    const id=$("#detailDownloadBtn")?.dataset.itemId;
    const item=allGames.find(x=>String(x.id)===String(id));
    if(!item)return;
    const button=$("#detailDownloadBtn");
    const note=$("#detailDownloadNote");
    const cost=Math.max(0,Math.floor(Number(item.coinCost)||0));
    const original=button.innerHTML;
    button.disabled=true;
    button.innerHTML='<span>⌛</span> VERIFYING...';
    try{
        if(cost>0&&!walletHasLoaded) await refreshCoinWallet();
        if(cost>0&&walletHasLoaded&&currentCoinBalance<cost){
            note.textContent="Insufficient Coins";
            note.style.color="#ff8a9d";
            return;
        }
        if(item.storagePath){
            const r=await coinApi(cost>0?"purchase":"download",{itemId:item.id});
            if(Number.isFinite(Number(r.balance))){
                currentCoinBalance=Number(r.balance);
                walletHasLoaded=true;
                try{localStorage.setItem(walletCacheKey(auth.currentUser.uid),JSON.stringify({balance:currentCoinBalance,transactions:walletTransactions}));}catch{}
            }
            renderCoinBalance();
            note.style.color="";
            note.textContent=cost>0?(cost+" coins deducted for this download. New balance: "+currentCoinBalance+"."):"Free download verified.";
            const url=getSafeExternalUrl(r.url);
            if(!url)throw new Error("Secure download link invalid.");
            window.location.assign(url);
        }else{
            if(cost>0)throw new Error("Paid package needs to be re-uploaded by the admin.");
            const url=getSafeExternalUrl(item.downloadUrl||item.packageStorageUrl||item.fileUrl||item.url||"");
            if(!url)throw new Error("Download is not available yet.");
            window.location.assign(url);
        }
    }catch(e){
        const message=String(e?.message||"");
        if(cost>0&&currentCoinBalance<cost&&/insufficient|authorization|permission|unauthorized/i.test(message)){
            note.textContent="Insufficient Coins";
        }else{
            note.textContent=message||"Download could not be verified.";
        }
        note.style.color="#ff8a9d";
    }finally{
        button.disabled=false;
        button.innerHTML=original;
    }
}

function setStatus(element, message, isError = false) {
    if (!element) return;
    element.textContent = message;
    element.style.color = isError ? "#ff7b91" : "#00f5ff";
}

function openAuthModal(mode = "signin") {
    const modal = $("#authModal");
    if (!modal) return;
    modal.classList.remove("hidden");
    setAuthMode(mode);
    setStatus($("#authStatus"), "");
}

function closeAuthModal() {
    $("#authModal")?.classList.add("hidden");
}

async function ensureBossUsernameReservation(user) {
    if (!user || !isSuperAdmin(user)) return;
    const username = "uikigamer";
    const usernameRef = doc(db, "usernames", username);
    await runTransaction(db, async (transaction) => {
        const usernameSnap = await transaction.get(usernameRef);
        if (usernameSnap.exists()) {
            if (usernameSnap.data().uid !== user.uid) {
                throw new Error("The Boss username @UikiGamer is already reserved by another account.");
            }
            return;
        }
        transaction.set(usernameRef, { uid: user.uid, username: "UikiGamer" });
    });
}

function setAuthMode(mode) {
    const isSignup = mode === "signup";
    $("#nameField")?.classList.toggle("hidden", !isSignup);
    $("#displayName")?.toggleAttribute("required", isSignup);
    $("#usernameField")?.classList.toggle("hidden", !isSignup);
    $("#username")?.toggleAttribute("required", isSignup);

    document.querySelectorAll(".auth-tab").forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.mode === mode);
    });

    const heading = $("#authHeading");
    if (heading) {
        heading.innerHTML = isSignup
            ? 'Create Your Account<br><span class="gradient-text">Join the Universe.</span>'
            : 'Your Adventure<br><span class="gradient-text">Starts Here.</span>';
    }

    const submit = $("#authSubmit");
    if (submit) submit.textContent = isSignup ? "CREATE ACCOUNT →" : "SIGN IN →";

    const password = $("#password");
    if (password) password.autocomplete = isSignup ? "new-password" : "current-password";

    const form = $("#authForm");
    if (form) form.dataset.mode = mode;
    setStatus($("#authStatus"), "");
}

const GAME_CACHE_KEY = "uikimodder-public-games-v1";
let allGames = [];
let hasLoadedGames = false;
try {
    const cachedGames = localStorage.getItem(GAME_CACHE_KEY);
    if (cachedGames) {
        const parsedGames = JSON.parse(cachedGames);
        if (Array.isArray(parsedGames)) {
            allGames = parsedGames;
            hasLoadedGames = true;
        }
    }
} catch (error) {
    console.warn("UIKIMODDER game cache could not be read:", error);
}
let activeCategory = "All";


function getSafeExternalUrl(value = "") {
    try {
        const url = new URL(String(value).trim());
        return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch {
        return "";
    }
}
function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, (char) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
}

function setActiveBottomTab(view) {
    document.querySelectorAll(".bottom-nav-item").forEach((button) => {
        button.classList.toggle("active", button.dataset.view === view || (view === "search" && button.dataset.view === "games"));
    });
}

function hideMainViews() {
    if (typeof stopDirectMessageListeners === "function") stopDirectMessageListeners();
    stopUserChatListeners();
    if (supportPostsUnsubscribe) {
        supportPostsUnsubscribe();
        supportPostsUnsubscribe = null;
    }
    supportReplyUnsubscribers.forEach((unsubscribe) => unsubscribe());
    supportReplyUnsubscribers = [];
    supportRepliesByPost = {};
    $(".hero-section")?.classList.add("hidden");
    $("#storeSection")?.classList.add("hidden");
    $("#appsSection")?.classList.add("hidden");
    $("#profileSection")?.classList.add("hidden");
    $("#adminSection")?.classList.add("hidden");
    $("#itemDetailSection")?.classList.add("hidden");
    $("#supportSection")?.classList.add("hidden");
    $("#coinsSection")?.classList.add("hidden");
    $("#peopleSearchSection")?.classList.add("hidden");
    $("#aiSection")?.classList.add("hidden");
}

function showStore(scroll = true) {
    hideMainViews();
    $("#storeSection")?.classList.remove("hidden");
    $("#bottomNav")?.classList.remove("hidden");
    setActiveBottomTab("games");
    if (scroll) $("#storeSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
    loadGames();
}

function showPeopleSearch() {
    if (!auth.currentUser) return openAuthModal("signin");
    hideMainViews();
    $("#peopleSearchSection")?.classList.remove("hidden");
    $("#bottomNav")?.classList.remove("hidden");
    setActiveBottomTab("search");
    $("#publicUserProfile")?.classList.add("hidden");
    $("#userPrivateChat")?.classList.add("hidden");
    $("#userChatsInbox")?.classList.add("hidden");
    $("#universalSearchResults")?.classList.remove("hidden");
    loadUserChatsInbox();
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function showApps() {
    hideMainViews();
    $("#appsSection")?.classList.remove("hidden");
    $("#bottomNav")?.classList.remove("hidden");
    setActiveBottomTab("apps");
    renderApps();
    window.scrollTo({ top: 0, behavior: "smooth" });
}
const AI_SETTINGS_KEY = "uikimodder_ai_settings_v1";
let aiConversation = [];
function readAISettings() {
    try { return JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || "{}"); }
    catch { return {}; }
}
function writeAIStatus(message, error=false) {
    const el=$("#aiSettingsStatus"); if(!el)return;
    el.textContent=message; el.classList.toggle("is-error",error);
}
function aiEndpoint(settings) {
    const raw = settings.provider === "openrouter" ? "https://openrouter.ai/api/v1" : settings.baseUrl;
    const base = String(raw || "").trim().replace(/\/+$/, "");
    if (!base.startsWith("https://")) throw new Error("Use a valid HTTPS API base URL.");
    return base.endsWith("/chat/completions") ? base : base + "/chat/completions";
}
function renderAISettings() {
    const settings=readAISettings();
    const boss=isSuperAdmin();
    $("#aiConfigCard")?.classList.toggle("hidden", !boss);
    $("#aiSettingsToggle")?.classList.toggle("hidden",!boss);
    $("#aiSettingsGear")?.classList.toggle("hidden",!boss);
    $("#aiSettingsPanel")?.classList.remove("hidden");
    if($("#aiProvider"))$("#aiProvider").value=settings.provider||"openrouter";
    if($("#aiBaseUrl"))$("#aiBaseUrl").value=settings.baseUrl||"";
    if($("#aiCustomModel"))$("#aiCustomModel").value=settings.model||"";
    if($("#aiModelManual"))$("#aiModelManual").value=settings.model||"";
    if($("#aiApiKey"))$("#aiApiKey").value=settings.apiKey||"";
    $("#aiOpenRouterFields")?.classList.toggle("hidden",(settings.provider||"openrouter")!=="openrouter");
    $("#aiCustomFields")?.classList.toggle("hidden",(settings.provider||"openrouter")!=="custom");
    $("#aiConfigHint").textContent=boss?"Boss account: configure the provider and API key for this browser.":"AI connection is configured on the Boss's browser only.";
    $("#aiPrompt").disabled=!settings.apiKey||!settings.model;
    $("#aiSendBtn").disabled=!settings.apiKey||!settings.model;
}
function showAI() {
    if(!auth.currentUser)return openAuthModal("signin");
    hideMainViews();
    $("#aiSection")?.classList.remove("hidden");
    $("#bottomNav")?.classList.remove("hidden");
    setActiveBottomTab("ai");
    renderAISettings();
    $("#aiConfigCard")?.classList.add("hidden");
    $("#aiChatCard")?.classList.remove("hidden");
    window.scrollTo({top:0,behavior:"smooth"});
}
function appendAIMessage(role,content) {
    const box=$("#aiMessages"); if(!box)return;
    box.querySelector(".ai-empty")?.remove();
    const item=document.createElement("div");
    item.className="ai-message "+(role==="user"?"ai-message-user":"ai-message-assistant");
    const label=document.createElement("small");label.textContent=role==="user"?"YOU":"AI ASSISTANT";
    const body=document.createElement("p");body.textContent=content;
    item.append(label,body);box.appendChild(item);box.scrollTop=box.scrollHeight;
}
async function loadOpenRouterModels() {
    const button=$("#aiLoadModels");const select=$("#aiModelSelect");
    if(!button||!select)return;
    button.disabled=true;button.textContent="LOADING...";
    try{
        const response=await fetch("https://openrouter.ai/api/v1/models");
        if(!response.ok)throw new Error("Could not load OpenRouter models ("+response.status+").");
        const payload=await response.json();
        const models=Array.isArray(payload.data)?payload.data:[];
        select.replaceChildren(new Option("Select an OpenRouter model",""));
        models.sort((a,b)=>String(a.name||a.id).localeCompare(String(b.name||b.id))).forEach(model=>{
            const option=new Option(String(model.name||model.id)+" · "+String(model.id),String(model.id));
            select.add(option);
        });
        const saved=readAISettings().model;if(saved)select.value=saved;
        writeAIStatus(models.length+" models loaded.");
    }catch(error){writeAIStatus(error.message||"Model list unavailable.",true);}
    finally{button.disabled=false;button.textContent="LOAD OPENROUTER MODELS";}
}
function initializeAI() {
    $("#aiSettingsGear")?.addEventListener("click",()=>{
        if(!isSuperAdmin())return;
        $("#aiConfigCard")?.classList.remove("hidden");
        $("#aiSettingsPanel")?.classList.remove("hidden");
        $("#aiChatCard")?.classList.add("hidden");
    });
    $("#aiSettingsToggle")?.addEventListener("click",()=>{
        $("#aiConfigCard")?.classList.add("hidden");
        $("#aiChatCard")?.classList.remove("hidden");
    });
    $("#aiProvider")?.addEventListener("change",event=>{
        const custom=event.target.value==="custom";
        $("#aiOpenRouterFields")?.classList.toggle("hidden",custom);
        $("#aiCustomFields")?.classList.toggle("hidden",!custom);
    });
    $("#aiModelSelect")?.addEventListener("change",event=>{if($("#aiModelManual"))$("#aiModelManual").value=event.target.value;});
    $("#aiLoadModels")?.addEventListener("click",loadOpenRouterModels);
    $("#aiSaveSettings")?.addEventListener("click",()=>{
        if(!isSuperAdmin()){writeAIStatus("Only the Boss account can change AI settings.",true);return;}
        const provider=$("#aiProvider").value;
        const model=String($("#aiModelManual").value|| (provider==="openrouter"?$("#aiModelSelect").value:$("#aiCustomModel").value)).trim();
        const apiKey=String($("#aiApiKey").value||"").trim();
        const baseUrl=String($("#aiBaseUrl").value||"").trim();
        if(!model||!apiKey){writeAIStatus("Enter an API key and model ID.",true);return;}
        try{aiEndpoint({provider,baseUrl});}catch(error){writeAIStatus(error.message,true);return;}
        localStorage.setItem(AI_SETTINGS_KEY,JSON.stringify({provider,model,apiKey,baseUrl}));
        writeAIStatus("Settings saved in this browser.");
        renderAISettings();
    });
    $("#aiChatForm")?.addEventListener("submit",async event=>{
        event.preventDefault();
        const settings=readAISettings();const prompt=String($("#aiPrompt").value||"").trim();
        if(!prompt)return;
        if(!settings.apiKey||!settings.model){appendAIMessage("assistant","Ask the Boss to configure an API key and model on this device.");return;}
        const button=$("#aiSendBtn");const input=$("#aiPrompt");
        appendAIMessage("user",prompt);input.value="";button.disabled=true;input.disabled=true;
        aiConversation.push({role:"user",content:prompt});
        const pending=document.createElement("div");pending.className="ai-message ai-message-assistant";pending.textContent="Thinking...";$("#aiMessages").appendChild(pending);
        try{
            const response=await fetch(aiEndpoint(settings),{
                method:"POST",headers:{"Authorization":"Bearer "+settings.apiKey,"Content-Type":"application/json"},
                body:JSON.stringify({model:settings.model,messages:aiConversation,temperature:0.7})
            });
            const data=await response.json().catch(()=>({}));
            if(!response.ok)throw new Error(data?.error?.message||"API request failed ("+response.status+").");
            const answer=data?.choices?.[0]?.message?.content;
            if(typeof answer!=="string"||!answer.trim())throw new Error("The provider returned an empty response.");
            const billableCharacters=Array.from(answer).length;
            if(billableCharacters>0){
                const charge=await coinApi("ai_charge",{characterCount:billableCharacters});
                if(Number.isFinite(Number(charge.balance))){
                    currentCoinBalance=Number(charge.balance);
                    walletTransactions=Array.isArray(charge.transactions)?charge.transactions:walletTransactions;
                    walletHasLoaded=true;
                    try{localStorage.setItem(walletCacheKey(auth.currentUser.uid),JSON.stringify({balance:currentCoinBalance,transactions:walletTransactions}));}catch{}
                    renderCoinBalance();
                }
            }
            pending.remove();aiConversation.push({role:"assistant",content:answer});appendAIMessage("assistant",answer);
        }catch(error){pending.remove();aiConversation.pop();const errorText=String(error?.message||"");appendAIMessage("assistant",/not enough coins|insufficient coins/i.test(errorText)?"Insufficient Coins!":"Request failed: "+(errorText||"Check your provider, model, key, and connection."));}
        finally{button.disabled=false;input.disabled=false;input.focus();renderAISettings();}
    });
    $("#aiClearChat")?.addEventListener("click",()=>{aiConversation=[];$("#aiMessages").innerHTML='<div class="ai-empty"><span>✦</span><strong>Start a conversation</strong></div>';});
}


function renderApps() {
    const container = $("#appsContainer");
    const empty = $("#appsEmptyState");
    if (!container || !empty) return;

    const apps = allGames.filter((item) =>
        String(item.type || "game").toLowerCase() === "app"
        && item.active !== false && item.published !== false
    );

    container.innerHTML = apps.map((item) => renderItemCard(item, "APP")).join("");
    empty.classList.toggle("hidden", apps.length !== 0);
}

let detailReturnView = "games";
function formatPackageSize(bytes) {
    const size = Number(bytes);
    if (!Number.isFinite(size) || size <= 0) return "Not listed";
    if (size < 1024 * 1024) return (size / 1024).toFixed(0) + " KB";
    return (size / (1024 * 1024)).toFixed(1) + " MB";
}

function showItemDetails(itemId) {
    const item = allGames.find((entry) => String(entry.id) === String(itemId));
    if (!item) return;

    detailReturnView = $("#appsSection")?.classList.contains("hidden") ? "games" : "apps";
    hideMainViews();
    $("#itemDetailSection")?.classList.remove("hidden");
    $("#bottomNav")?.classList.remove("hidden");

    const name = item.name || item.title || item.gameName || "Untitled";
    const image = item.imageUrl || item.iconUrl || item.thumbnail || item.image || "";
    const description = item.description || "More information about this item will be added soon.";
    const type = String(item.type || "game").toLowerCase() === "app" ? "APP" : "GAME";
    const category = type === "APP" ? "Application" : (item.category || "Other");
    const packageName = item.fileName || item.iconFileName || "Download package";
    const download = getSafeExternalUrl(item.downloadUrl || item.packageStorageUrl || item.fileUrl || item.url || item.downloadURL || "");

    $("#detailName").textContent = name;
    $("#detailTypeBadge").textContent = type;
    $("#detailCategory").textContent = category;
    $("#detailFileSize").textContent = formatPackageSize(item.fileSize);
    $("#detailFileType").textContent = packageName.length > 24 ? packageName.slice(0, 21) + "…" : packageName;
    $("#detailDescription").textContent = description;

    const cover = $("#detailCoverImage");
    const icon = $("#detailAppIcon");
    if (image) {
        cover.src = image;
        cover.alt = name + " artwork";
        cover.classList.remove("hidden");
        icon.innerHTML = '<img src="' + escapeHTML(image) + '" alt="' + escapeHTML(name) + ' icon">';
    } else {
        cover.removeAttribute("src");
        cover.classList.add("hidden");
        icon.innerHTML = "<span>" + (type === "APP" ? "▦" : "🎮") + "</span>";
    }

    const downloadButton = $("#detailDownloadBtn");
    const downloadNote = $("#detailDownloadNote");
    downloadButton.dataset.itemId=String(item.id);downloadButton.disabled=false;downloadNote.style.color="";
    const coinCost=Math.max(0,Math.floor(Number(item.coinCost)||0));
    if (download || item.storagePath) {
        downloadButton.href = download;
        downloadButton.classList.remove("is-disabled");
        downloadButton.removeAttribute("aria-disabled");
        downloadButton.setAttribute("download", item.fileName || "");
        downloadButton.innerHTML = coinCost>0 ? "<span>✦</span> BUY FOR "+coinCost+" COINS" : "<span>⬇</span> DOWNLOAD FREE";
        downloadNote.textContent = coinCost>0 ? "Coins are deducted every time you download this item." : "Free download. No coins will be deducted.";
    } else {
        downloadButton.href = "#";
        downloadButton.classList.add("is-disabled");
        downloadButton.setAttribute("aria-disabled", "true");
        downloadButton.removeAttribute("download");
        downloadButton.innerHTML = "<span>⌛</span> COMING SOON";
        downloadNote.textContent = "The download package is not available yet.";
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
}

function returnFromItemDetails() {
    if (detailReturnView === "apps") showApps();
    else showStore();
}

function showAdminUpload() {
    if (!isSuperAdmin() && !currentUserIsCreator) return;
    hideMainViews();
    $("#adminSection")?.classList.remove("hidden");
    $("#bottomNav")?.classList.remove("hidden");
    setActiveBottomTab("upload");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function stopDirectMessageListeners() {
    if (dmInboxUnsubscribe) dmInboxUnsubscribe();
    if (dmConversationUnsubscribe) dmConversationUnsubscribe();
    if (dmMessagesUnsubscribe) dmMessagesUnsubscribe();
    dmInboxUnsubscribe = null;
    dmConversationUnsubscribe = null;
    dmMessagesUnsubscribe = null;
    dmActiveConversationId = null;
}

function getSupportAuthorName(user) {
    const rawName = String(user?.displayName || user?.email?.split("@")[0] || "UIKIMODDER Member").trim();
    return rawName.slice(0, 40) || "UIKIMODDER Member";
}

function isSuperAdmin(user = auth.currentUser) {
    return (user?.email || "").toLowerCase() === "abdullahcheemakv@gmail.com" || user?.uid === "wtv5hpZyBYU7QJiaqurRVhJ7f1G2";
}

async function checkCurrentUserAdmin(user) {
    if (!user || isSuperAdmin(user)) return false;
    try {
        const adminSnapshot = await getDoc(doc(db, "admins", user.uid));
        const data = adminSnapshot.exists() ? adminSnapshot.data() : {};
        return data.active === true && String(data.role || "").toLowerCase() === "content_creator";
    } catch (error) {
        console.warn("Content creator role could not be verified:", error);
        return false;
    }
}

function showSupportBoardWithInbox() {
    hideMainViews();
    $("#supportSection")?.classList.remove("hidden");
    $("#bottomNav")?.classList.remove("hidden");
    setActiveBottomTab("support");
    setSupportMode("inbox");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function showSupportBoard() {
    hideMainViews();
    $("#supportSection")?.classList.remove("hidden");
    $("#bottomNav")?.classList.remove("hidden");
    setActiveBottomTab("support");
    setSupportMode("private");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function setSupportMode(mode) {
    activeSupportMode = ["public", "inbox"].includes(mode) ? mode : "private";
    const user = auth.currentUser;
    if (dmPublicMessagesUnsubscribe) { dmPublicMessagesUnsubscribe(); dmPublicMessagesUnsubscribe = null; }
    stopDirectMessageListeners();
    if (activeSupportMode !== "inbox") stopUserChatListeners();

    $("#dmPrivateModeBtn")?.classList.toggle("is-active", activeSupportMode === "private");
    $("#dmPublicModeBtn")?.classList.toggle("is-active", activeSupportMode === "public");
    $("#dmInboxModeBtn")?.classList.toggle("is-active", activeSupportMode === "inbox");
    $("#dmPrivateModeBtn")?.setAttribute("aria-pressed", String(activeSupportMode === "private"));
    $("#dmPublicModeBtn")?.setAttribute("aria-pressed", String(activeSupportMode === "public"));
    $("#dmInboxModeBtn")?.setAttribute("aria-pressed", String(activeSupportMode === "inbox"));
    $("#dmPrivateModePanel")?.classList.toggle("hidden", activeSupportMode !== "private");
    $("#dmPublicModePanel")?.classList.toggle("hidden", activeSupportMode !== "public");
    $("#dmInboxModePanel")?.classList.toggle("hidden", activeSupportMode !== "inbox");
    $("#dmTopSubtitle").textContent = activeSupportMode === "private" ? "Private support conversation" : activeSupportMode === "public" ? "Public community conversation" : "Your private player conversations";
    $("#dmSecureLabel").textContent = activeSupportMode === "private" ? "PRIVATE" : activeSupportMode === "public" ? "PUBLIC" : "INBOX";

    if (activeSupportMode === "private") {
        $("#dmSignInPanel")?.classList.toggle("hidden", Boolean(user));
        $("#dmAdminInbox")?.classList.toggle("hidden", !(user && currentUserIsAdmin));
        $("#dmUserChat")?.classList.toggle("hidden", !(user && !currentUserIsAdmin));
        if (!user) stopDirectMessageListeners();
        else if (currentUserIsAdmin) loadOwnerInbox();
        else loadUserConversation(user);
    } else if (activeSupportMode === "public") {
        $("#dmPublicSignInPanel")?.classList.toggle("hidden", Boolean(user));
        $("#dmPublicChat")?.classList.toggle("hidden", !user);
        if (user) loadPublicChat();
    } else {
        $("#userInboxSignIn")?.classList.toggle("hidden", Boolean(user));
        $("#userChatsInbox")?.classList.toggle("hidden", !user);
        $("#userPrivateChat")?.classList.add("hidden");
        if (user) loadUserChatsInbox(); else stopUserChatListeners();
    }
}

function formatDMDate(value) {
    if (!value) return "";
    const date = value.toDate ? value.toDate() : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function dmSafeText(value) {
    return escapeHTML(String(value || "")).replace(/\n/g, "<br>");
}

function renderDMMessages(container, snapshot, isOwnerView, pinned) {
    if (!container) return;
    if (snapshot.empty) {
        container.innerHTML = '<div class="dm-chat-empty"><strong>How can we help?</strong><span>Send a private message to the UIKIMODDER Boss. Only you and authorized admins can read this conversation.</span></div>';
        return;
    }
    container.innerHTML = snapshot.docs.map((entry) => {
        const msg = entry.data();
        const own = isOwnerView ? msg.role === "admin" : msg.authorUid === auth.currentUser?.uid;
        const pinnedMark = pinned?.messageId === entry.id ? '<span class="dm-message-pin-label">PINNED</span>' : "";
        const pinButton = isOwnerView
            ? '<button type="button" class="dm-pin-btn" data-dm-pin="' + escapeHTML(entry.id) + '" data-dm-text="' + escapeHTML(String(msg.text || "").slice(0, 220)) + '">' + (pinned?.messageId === entry.id ? "Pinned" : "Pin") + '</button>'
            : "";
        return '<article class="dm-message-row ' + (own ? "is-own" : "") + '" data-message-id="' + escapeHTML(entry.id) + '">' +
            '<div class="dm-message-bubble">' +
            '<div class="dm-message-meta"><strong>' + (msg.role === "admin" ? "UIKIMODDER Boss" : escapeHTML(msg.authorName || "Member")) + '</strong><time>' + escapeHTML(formatDMDate(msg.createdAt)) + '</time></div>' +
            '<p>' + dmSafeText(msg.text) + '</p>' + pinnedMark + pinButton +
            '</div></article>';
    }).join("");
    container.scrollTop = container.scrollHeight;
}

function watchDMConversation(conversationId, isOwnerView) {
    if (dmMessagesUnsubscribe) dmMessagesUnsubscribe();
    dmActiveConversationId = conversationId;
    const messageContainer = isOwnerView ? $("#dmAdminMessages") : $("#dmUserMessages");
    const pinnedContainer = isOwnerView ? $("#dmAdminPinned") : $("#dmUserPinned");
    const conversationRef = doc(db, "privateConversations", conversationId);

    if (dmConversationUnsubscribe) dmConversationUnsubscribe();
    dmConversationUnsubscribe = onSnapshot(conversationRef, (conversationSnap) => {
        const data = conversationSnap.exists() ? conversationSnap.data() : {};
        const pinned = data.pinnedMessageId ? {
            messageId: data.pinnedMessageId,
            text: data.pinnedText || ""
        } : null;
        if (pinnedContainer) {
            pinnedContainer.classList.toggle("hidden", !pinned);
            pinnedContainer.textContent = pinned ? "PINNED MESSAGE  ·  " + pinned.text : "";
        }
        if (isOwnerView) {
            const name = data.userName || "UIKIMODDER Member";
            const email = data.userEmail || "";
            $("#dmAdminChatHeader").innerHTML = '<div class="dm-avatar">' + escapeHTML(name.charAt(0).toUpperCase()) + '</div><div><strong>' + escapeHTML(name) + '</strong><span>' + escapeHTML(email) + ' · Private conversation</span></div>';
        }
        const messagesQuery = query(collection(db, "privateConversations", conversationId, "messages"), orderBy("createdAt", "asc"), limit(200));
        if (dmMessagesUnsubscribe) dmMessagesUnsubscribe();
        dmMessagesUnsubscribe = onSnapshot(messagesQuery, (snapshot) => {
            renderDMMessages(messageContainer, snapshot, isOwnerView, pinned);
        }, (error) => {
            console.error("Private messages could not load:", error);
            if (messageContainer) messageContainer.innerHTML = '<div class="dm-chat-empty">Messages could not load. Check Firestore rules.</div>';
        });
    }, (error) => {
        console.error("Private conversation could not load:", error);
    });
}

async function loadUserConversation(user) {
    stopDirectMessageListeners();
    const conversationRef = doc(db, "privateConversations", user.uid);
    dmConversationUnsubscribe = onSnapshot(conversationRef, (snapshot) => {
        if (!snapshot.exists()) {
            const box = $("#dmUserMessages");
            if (box) box.innerHTML = '<div class="dm-chat-empty"><strong>Welcome to private messages.</strong><span>Send your first private message below. Our team will reply here.</span></div>';
            $("#dmUserPinned")?.classList.add("hidden");
            return;
        }
        watchDMConversation(user.uid, false);
    }, (error) => {
        console.error("Could not open private conversation:", {
            code: error?.code || "unknown",
            message: error?.message || String(error),
            error
        });
        const box = $("#dmUserMessages");
        if (box) {
            box.innerHTML = '<div class="dm-chat-empty">Private inbox error: ' +
                escapeHTML(getDMErrorMessage(error)) +
                '<br><small>Ask the site administrator to publish the latest Firestore rules.</small></div>';
        }
    });
}

function loadOwnerInbox() {
    const previouslySelected = dmActiveConversationId;
    stopDirectMessageListeners();
    dmActiveConversationId = previouslySelected;
    const list = $("#dmConversationList");
    if (list) list.innerHTML = '<div class="dm-list-empty">Loading private messages…</div>';
    const inboxQuery = query(collection(db, "privateConversations"), orderBy("lastMessageAt", "desc"), limit(100));
    dmInboxUnsubscribe = onSnapshot(inboxQuery, (snapshot) => {
        dmConversations = snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
        $("#dmInboxCount").textContent = String(dmConversations.length);
        if (!dmConversations.length) {
            list.innerHTML = '<div class="dm-list-empty">No messages yet. New user conversations will appear here.</div>';
            return;
        }
        list.innerHTML = dmConversations.map((item) => {
            const active = item.id === dmActiveConversationId;
            return '<button type="button" class="dm-conversation-item ' + (active ? "is-active" : "") + '" data-dm-conversation="' + escapeHTML(item.id) + '">' +
                '<span class="dm-list-avatar">' + escapeHTML(String(item.userName || "U").charAt(0).toUpperCase()) + '</span>' +
                '<span class="dm-list-copy"><strong>' + escapeHTML(item.userName || "UIKIMODDER User") + '</strong><small>' + escapeHTML(item.lastMessage || "New conversation") + '</small></span>' +
                '<time>' + escapeHTML(formatDMDate(item.lastMessageAt)) + '</time>' +
                (item.pinnedMessageId ? '<span class="dm-list-pin">PIN</span>' : '') +
                '</button>';
        }).join("");
        if (dmActiveConversationId) {
            const activeItem = dmConversations.find((item) => item.id === dmActiveConversationId);
            if (activeItem) watchDMConversation(activeItem.id, true);
        }
    }, (error) => {
        console.error("Owner inbox could not load:", {
            code: error?.code || "unknown",
            message: error?.message || String(error),
            error
        });
        list.innerHTML = '<div class="dm-list-empty">Inbox error: ' +
            escapeHTML(getDMErrorMessage(error)) +
            '<br><small>Check the admin account and published Firestore rules.</small></div>';
    });
}

function renderPublicMessages(snapshot) {
    const container = $("#dmPublicMessages");
    if (!container) return;
    if (snapshot.empty) {
        container.innerHTML = '<div class="dm-chat-empty"><strong>Start the community conversation.</strong><span>Be respectful. Do not share passwords, phone numbers, addresses, or other private information.</span></div>';
        return;
    }
    container.innerHTML = snapshot.docs.slice().reverse().map((entry) => {
        const message = entry.data();
        const own = message.authorUid === auth.currentUser?.uid;
        const isBossMessage = message.role === "admin";
        const isCreatorMessage = message.role === "content_creator";
        const author = isBossMessage ? "UIKIMODDER Boss" : (message.authorName || "Member");
        const roleLabel = isBossMessage
            ? '<span class="dm-public-role">BOSS</span>'
            : (isCreatorMessage ? '<span class="dm-public-role">CONTENT CREATOR</span>' : "");
        return '<article class="dm-message-row ' + (own ? "is-own" : "") + '">' +
            '<div class="dm-message-bubble">' +
            '<div class="dm-message-meta"><strong>' + escapeHTML(author) + roleLabel + '</strong><time>' + escapeHTML(formatDMDate(message.createdAt)) + '</time></div>' +
            '<p>' + dmSafeText(message.text) + '</p>' +
            '</div></article>';
    }).join("");
    container.scrollTop = container.scrollHeight;
}

function loadPublicChat() {
    if (dmPublicMessagesUnsubscribe) dmPublicMessagesUnsubscribe();
    const container = $("#dmPublicMessages");
    if (container) container.innerHTML = '<div class="dm-chat-empty">Loading public messages…</div>';
    const publicQuery = query(
        collection(db, "supportPublicMessages"),
        orderBy("createdAt", "desc"),
        limit(200)
    );
    dmPublicMessagesUnsubscribe = onSnapshot(publicQuery, (snapshot) => {
        $("#dmPublicCount").textContent = String(snapshot.size);
        renderPublicMessages(snapshot);
    }, (error) => {
        console.error("Public community chat could not load:", {
            code: error?.code || "unknown",
            message: error?.message || String(error),
            error
        });
        if (container) {
            container.innerHTML = '<div class="dm-chat-empty">Public chat could not load: ' +
                escapeHTML(getDMErrorMessage(error)) + '</div>';
        }
    });
}

async function sendPublicMessage(user, text) {
    const clean = String(text || "").trim();
    if (!clean || clean.length > 1000) {
        throw new Error("Messages must contain 1 to 1000 characters.");
    }
    let role = "member";
    if (isSuperAdmin(user)) {
        role = "admin";
    } else if (currentUserIsCreator || await checkCurrentUserAdmin(user)) {
        currentUserIsCreator = true;
        role = "content_creator";
    }
    await addDoc(collection(db, "supportPublicMessages"), {
        text: clean,
        authorUid: user.uid,
        authorName: getSupportAuthorName(user),
        role,
        createdAt: serverTimestamp()
    });
}

async function sendDMMessage(conversationId, user, text, isAdmin) {
    const clean = String(text || "").trim();
    if (!clean || clean.length > 1500) throw new Error("Message must be between 1 and 1500 characters.");

    const conversationRef = doc(db, "privateConversations", conversationId);
    const conversationSnap = await getDoc(conversationRef);
    const authorName = getSupportAuthorName(user);
    const isNewConversation = !conversationSnap.exists();

    const messageData = {
        text: clean,
        authorUid: user.uid,
        authorName: isAdmin ? "UIKIMODDER Boss" : authorName,
        role: isAdmin ? "admin" : "member",
        createdAt: serverTimestamp()
    };

    if (isNewConversation) {
        if (isAdmin) throw new Error("This conversation no longer exists.");

        await setDoc(conversationRef, {
            ownerUid: user.uid,
            userName: authorName,
            userEmail: user.email || "",
            createdAt: serverTimestamp(),
            lastMessage: clean.slice(0, 140),
            lastMessageAt: serverTimestamp()
        });
    }

    // The message write is the delivery operation. A failure to refresh the
    // inbox preview must not make an already-saved message look unsent.
    await addDoc(
        collection(db, "privateConversations", conversationId, "messages"),
        messageData
    );

    // New conversations already received their preview in setDoc above.
    // Existing conversations need their preview updated, but this is
    // deliberately best-effort so a preview-only failure cannot cause
    // users to resend a message that was already delivered.
    if (!isNewConversation) {
        try {
            await updateDoc(conversationRef, {
                lastMessage: (isAdmin ? "Boss: " : "") + clean.slice(0, 140),
                lastMessageAt: serverTimestamp()
            });
        } catch (error) {
            console.warn("Message was saved, but the conversation preview did not update:", error);
        }
    }
}

function getDMErrorMessage(error) {
    const code = String(error?.code || "");
    if (code === "permission-denied") {
        return "Message blocked by Firestore security rules (permission-denied).";
    }
    if (code === "unauthenticated") {
        return "Your sign-in session expired. Please sign in again.";
    }
    if (code === "unavailable" || code === "network-request-failed") {
        return "Network connection problem. Check your internet and try again.";
    }
    if (code === "failed-precondition") {
        return "Firestore is not ready for this request. Check the Firebase setup.";
    }
    return code ? "Message failed (" + code + "). Please try again." : "Message could not be sent. Please try again.";
}

function initializeSupportBoard() {
    $("#supportOpen")?.addEventListener("click", showSupportBoard);
    $("#supportBackBtn")?.addEventListener("click", () => {
        stopDirectMessageListeners();
        if (auth.currentUser) showStore();
        else {
            $("#supportSection")?.classList.add("hidden");
            $(".hero-section")?.classList.remove("hidden");
            window.scrollTo({ top: 0, behavior: "smooth" });
        }
    });
    $("#dmSignInBtn")?.addEventListener("click", () => openAuthModal("signin"));
    $("#dmPublicSignInBtn")?.addEventListener("click", () => openAuthModal("signin"));
    $("#dmPrivateModeBtn")?.addEventListener("click", () => setSupportMode("private"));
    $("#dmPublicModeBtn")?.addEventListener("click", () => setSupportMode("public"));
    $("#dmInboxModeBtn")?.addEventListener("click", (event) => {
        event.preventDefault();
        setSupportMode("inbox");
    });
    $("#userInboxSignInBtn")?.addEventListener("click", () => openAuthModal("signin"));

    $("#dmPublicMessageForm")?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const user = auth.currentUser;
        if (!user) return openAuthModal("signin");
        const input = $("#dmPublicMessageInput");
        const button = event.currentTarget.querySelector("button");
        const value = input.value.trim();
        if (!value) return;
        button.disabled = true;
        button.textContent = "Sending…";
        try {
            await sendPublicMessage(user, value);
            input.value = "";
            $("#dmPublicStatus").textContent = "Your message is now visible to the community.";
        } catch (error) {
            console.error("Public message failed:", {
                code: error?.code || "unknown",
                message: error?.message || String(error),
                error
            });
            $("#dmPublicStatus").textContent = getDMErrorMessage(error);
        } finally {
            button.disabled = false;
            button.textContent = "Send";
        }
    });

    $("#dmUserMessageForm")?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const user = auth.currentUser;
        if (!user) return openAuthModal("signin");
        const input = $("#dmUserMessageInput");
        const button = event.currentTarget.querySelector("button");
        const value = input.value.trim();
        if (!value) return;
        button.disabled = true;
        button.textContent = "Sending…";
        try {
            await sendDMMessage(user.uid, user, value, false);
            input.value = "";
            $("#dmUserStatus").textContent = "Message sent privately.";
        } catch (error) {
            console.error("Private message failed:", {
                code: error?.code || "unknown",
                message: error?.message || String(error),
                error
            });
            $("#dmUserStatus").textContent = getDMErrorMessage(error);
        } finally {
            button.disabled = false;
            button.textContent = "Send";
        }
    });

    $("#dmAdminReplyForm")?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const user = auth.currentUser;
        const input = $("#dmAdminReplyInput");
        const button = event.currentTarget.querySelector("button");
        const status = $("#dmAdminReplyStatus");
        const value = input?.value.trim() || "";

        if (!user) {
            if (status) status.textContent = "Your Boss session has expired. Sign in again.";
            return;
        }
        if (!currentUserIsAdmin) {
            if (status) status.textContent = "Boss permission was not detected. Refresh the page and sign in again.";
            return;
        }
        if (!dmActiveConversationId) {
            if (status) status.textContent = "Select a user conversation before sending a reply.";
            return;
        }
        if (!value) {
            if (status) status.textContent = "Write a message first.";
            input?.focus();
            return;
        }

        button.disabled = true;
        button.textContent = "Sending…";
        if (status) status.textContent = "Sending private reply…";
        try {
            await sendDMMessage(dmActiveConversationId, user, value, true);
            input.value = "";
            if (status) status.textContent = "Reply sent successfully.";
        } catch (error) {
            console.error("Boss reply failed:", {
                code: error?.code || "unknown",
                message: error?.message || String(error),
                error
            });
            if (status) status.textContent = getDMErrorMessage(error);
        } finally {
            button.disabled = false;
            button.textContent = "Send";
        }
    });

    $("#dmConversationList")?.addEventListener("click", (event) => {
        const button = event.target.closest("[data-dm-conversation]");
        if (!button || !currentUserIsAdmin) return;
        dmActiveConversationId = button.dataset.dmConversation;
        $("#dmConversationList")?.querySelectorAll("[data-dm-conversation]").forEach((item) => {
            item.classList.toggle("is-active", item === button);
        });
        $("#dmAdminReplyForm")?.classList.remove("hidden");
        const status = $("#dmAdminReplyStatus");
        if (status) status.textContent = "";
        // Keep the inbox listener alive; only switch the selected conversation.
        watchDMConversation(dmActiveConversationId, true);
        $("#dmAdminReplyInput")?.focus();
    });

    $("#dmAdminMessages")?.addEventListener("click", async (event) => {
        const button = event.target.closest("[data-dm-pin]");
        if (!button || !currentUserIsAdmin || !dmActiveConversationId) return;
        button.disabled = true;
        try {
            await updateDoc(doc(db, "privateConversations", dmActiveConversationId), {
                pinnedMessageId: button.dataset.dmPin,
                pinnedText: button.dataset.dmText || "",
                pinnedAt: serverTimestamp(),
                pinnedBy: auth.currentUser.uid
            });
        } catch (error) {
            console.error("Pin message failed:", error);
            uiNotice("Only an authorized admin can pin a message.");
        } finally {
            button.disabled = false;
        }
    });
}


function stopUserChatListeners() {
    if (userChatsInboxUnsubscribe) { userChatsInboxUnsubscribe(); userChatsInboxUnsubscribe = null; }
    if (userChatMessagesUnsubscribe) { userChatMessagesUnsubscribe(); userChatMessagesUnsubscribe = null; }
}
function safeUserDisplay(profile, fallback="Gamer") {
    const value = profile?.displayName || profile?.realName || profile?.fullName ||
        profile?.name || profile?.publicName || profile?.authDisplayName ||
        fallback || "Gamer";
    return String(value).trim().slice(0,40) || "Gamer";
}
function renderUniversalSearch(term) {
    const box=$("#universalSearchResults");
    if(!box)return;
    const q=String(term||"").trim().toLowerCase();
    if(!q){box.innerHTML='<div class="universal-search-empty">Start typing to find games, apps, or players.</div>';return;}
    const matches=allGames.filter(item=>{
      const name=String(item.name||item.title||item.gameName||"").toLowerCase();
      const desc=String(item.description||"").toLowerCase();
      return name.includes(q)||desc.includes(q);
    }).slice(0,12);
    const items=matches.map(item=>{
      const title=item.name||item.title||item.gameName||"Untitled";
      const kind=String(item.type||"game").toLowerCase()==="app"?"APP":"GAME";
      const image=getSafeExternalUrl(item.imageUrl||item.iconUrl||item.thumbnail||item.image||"");
      return '<button type="button" class="universal-result-card" data-universal-item="'+escapeHTML(item.id)+'"><span class="universal-result-art">'+(image?'<img src="'+escapeHTML(image)+'" alt="">':(kind==="APP"?"▦":"🎮"))+'</span><span><strong>'+escapeHTML(title)+'</strong><small>'+kind+' · '+escapeHTML(item.category||"UIKIMODDER")+'</small></span><b>›</b></button>';
    }).join("");
    box.innerHTML=items||'<div class="universal-search-empty">No games or apps found for this search.</div>';
    if(/^[a-z0-9_]{3,20}$/i.test(q)) {
      getDoc(doc(db,"usernames",q)).then(async snap=>{
        if(!snap.exists()||$("#universalSearchInput")?.value.trim().toLowerCase()!==q)return;
        const uid=snap.data().uid;
        if(!uid||uid===auth.currentUser?.uid)return;
        const profileSnap=await getDoc(doc(db,"users",uid));
        if(!profileSnap.exists())return;
        const profile=profileSnap.data();
        if($("#universalSearchInput")?.value.trim().toLowerCase()!==q)return;
        const userCard='<button type="button" class="universal-result-card universal-user-result" data-public-user="'+escapeHTML(uid)+'"><span class="universal-result-art">♙</span><span><strong>'+escapeHTML(safeUserDisplay(profile))+'</strong><small>PLAYER · '+escapeHTML(profile.username||q)+'</small></span><b>VIEW ›</b></button>';
        box.insertAdjacentHTML("afterbegin",userCard);
      }).catch(error=>console.warn("Username lookup failed:",error));
    }
}
async function openPublicUserProfile(uid) {
    if(!auth.currentUser)return openAuthModal("signin");
    if(uid===auth.currentUser.uid){showProfile();return;}
    const profileSnap=await getDoc(doc(db,"users",uid));
    if(!profileSnap.exists())throw new Error("This player profile is unavailable.");
    const profile=profileSnap.data();
    activeUserChatPeer={uid,username:String(profile.username||"player"),displayName:safeUserDisplay(profile)};
    $("#universalSearchResults")?.classList.add("hidden");
    $("#userChatsInbox")?.classList.add("hidden");
    $("#publicUserProfile")?.classList.remove("hidden");
    $("#userPrivateChat")?.classList.add("hidden");
    $("#publicProfileName").textContent=activeUserChatPeer.displayName;
    $("#publicProfileUsername").textContent=activeUserChatPeer.username;
    $("#publicProfileAvatar").textContent=activeUserChatPeer.displayName.charAt(0).toUpperCase()||"G";
    $("#publicProfileCoins").textContent="Loading...";
    const button=$("#publicProfileMessage"); if(button)button.disabled=false;
    try{
      const result=await coinApi("profile_wallet",{targetUid:uid});
      if(activeUserChatPeer?.uid===uid)$("#publicProfileCoins").textContent=Math.max(0,Number(result.balance)||0).toLocaleString();
    }catch(error){
      console.warn("Public coin balance unavailable:",error);
      if(activeUserChatPeer?.uid===uid)$("#publicProfileCoins").textContent="Unavailable";
    }
}
function userConversationId(a,b){return [String(a),String(b)].sort().join("__");}
async function openUserPrivateChat(peer) {
    const me=auth.currentUser;
    if(!me||!peer?.uid||peer.uid===me.uid)return;
    // Always prefer the real display name saved in the user's Firestore profile.
    try {
        const profileSnap=await getDoc(doc(db,"users",peer.uid));
        if(profileSnap.exists()){
            const profile=profileSnap.data();
            peer={...peer,username:String(profile.username||peer.username||"player"),displayName:safeUserDisplay(profile,peer.displayName||peer.username||"Gamer")};
        }
    } catch(error) {
        console.warn("Could not refresh chat participant profile:",error);
    }
    activeUserChatPeer=peer;
    showSupportBoardWithInbox();
    $("#userChatsInbox")?.classList.add("hidden");
    $("#userPrivateChat")?.classList.remove("hidden");
    const id=userConversationId(me.uid,peer.uid);
    activeUserConversationId=id;
    const names={[me.uid]:me.displayName||me.email?.split("@")[0]||"Gamer",[peer.uid]:peer.displayName||peer.username||"Gamer"};
    const ref=doc(db,"userConversations",id);
    const snap=await getDoc(ref);
    if(!snap.exists()){
      await setDoc(ref,{participantUids:[me.uid,peer.uid],participantNames:names,createdAt:serverTimestamp(),lastMessage:"",lastMessageAt:serverTimestamp()});
    }
    $("#publicUserProfile")?.classList.add("hidden");
    $("#universalSearchResults")?.classList.add("hidden");
    $("#userChatsInbox")?.classList.add("hidden");
    $("#userPrivateChat")?.classList.remove("hidden");
    $("#userChatName").textContent=peer.displayName||peer.username||"Player";
    $("#userChatUsername").textContent=peer.username||"Private conversation";
    $("#userChatAvatar").textContent=(peer.displayName||peer.username||"G").charAt(0).toUpperCase();
    if(userChatMessagesUnsubscribe)userChatMessagesUnsubscribe();
    const messagesQuery=query(collection(db,"userConversations",id,"messages"),orderBy("createdAt","asc"),limit(200));
    userChatMessagesUnsubscribe=onSnapshot(messagesQuery,snapshot=>{
      const box=$("#userChatMessages");if(!box)return;
      box.innerHTML=snapshot.empty?'<div class="dm-chat-empty">Start a private conversation.</div>':snapshot.docs.map(d=>{
        const m=d.data(),own=m.authorUid===auth.currentUser?.uid;
        return '<article class="dm-message-row '+(own?"is-own":"")+'"><div class="dm-message-bubble"><div class="dm-message-meta"><strong>'+escapeHTML(own?"You":m.authorName||"Player")+'</strong><time>'+escapeHTML(formatDMDate(m.createdAt))+'</time></div><p>'+dmSafeText(m.text)+'</p></div></article>';
      }).join("");
      box.scrollTop=box.scrollHeight;
    },error=>{console.error("User chat read failed:",error);$("#userChatStatus").textContent=getDMErrorMessage(error);});
}
function loadUserChatsInbox() {
    const user=auth.currentUser;if(!user)return;
    if(userChatsInboxUnsubscribe)userChatsInboxUnsubscribe();
    const q=query(collection(db,"userConversations"),where("participantUids","array-contains",user.uid),limit(50));
    userChatsInboxUnsubscribe=onSnapshot(q,snapshot=>{
      const box=$("#userChatsList");if(!box)return;
      const docs=snapshot.docs.slice().sort((a,b)=>{
        const av=a.data().lastMessageAt?.toMillis?.()||0,bv=b.data().lastMessageAt?.toMillis?.()||0;return bv-av;
      });
      const count=$("#userChatsCount");if(count)count.textContent=String(docs.length);
      if(!docs.length){
        box.innerHTML='<div class="universal-search-empty">No private chats yet. Search for a player to start one.</div>';
        return;
      }
      Promise.all(docs.map(async d=>{
        const data=d.data(),peerUid=(data.participantUids||[]).find(x=>x!==user.uid);
        let peerName=data.participantNames?.[peerUid]||"Gamer";
        if(peerUid){
          try{
            const profileSnap=await getDoc(doc(db,"users",peerUid));
            if(profileSnap.exists()){
              const profile=profileSnap.data();
              peerName=safeUserDisplay(profile,profile.username||peerName);
            }
          }catch(error){console.warn("Inbox profile name lookup failed:",error);}
        }
        return '<button type="button" class="universal-result-card" data-open-user-chat="'+escapeHTML(d.id)+'" data-peer-uid="'+escapeHTML(peerUid||"")+'" data-peer-name="'+escapeHTML(peerName)+'"><span class="universal-result-art">✉</span><span><strong>'+escapeHTML(peerName)+'</strong><small>'+escapeHTML(data.lastMessage||"Private conversation")+'</small></span><b>›</b></button>';
      })).then(cards=>{
        if(auth.currentUser?.uid!==user.uid||!$("#userChatsList"))return;
        box.innerHTML=cards.join("");
      });
    },error=>{
      console.error("User chat inbox failed:",{code:error?.code||"unknown",message:error?.message||String(error),error});
      const box=$("#userChatsList");
      if(box){
        const detail=error?.code==="permission-denied"
          ?"Inbox access was denied. Check that the conversation document has participantUids containing your signed-in UID and that these rules are published in the same Firebase project."
          :getDMErrorMessage(error);
        box.innerHTML='<div class="universal-search-empty">'+escapeHTML(detail)+'</div>';
      }
    });
}
async function sendUserPrivateMessage(textValue) {
    const me=auth.currentUser,peer=activeUserChatPeer,id=activeUserConversationId;
    const clean=String(textValue||"").trim();
    if(!me||!peer||!id||!clean||clean.length>1500)throw new Error("Write a message between 1 and 1500 characters.");
    const ref=doc(db,"userConversations",id);
    const snap=await getDoc(ref);
    if(!snap.exists()||!(snap.data().participantUids||[]).includes(me.uid))throw new Error("This private conversation is unavailable.");
    await addDoc(collection(db,"userConversations",id,"messages"),{text:clean,authorUid:me.uid,authorName:me.displayName||me.email?.split("@")[0]||"Gamer",createdAt:serverTimestamp()});
    try{await updateDoc(ref,{lastMessage:clean.slice(0,140),lastMessageAt:serverTimestamp()});}catch(error){console.warn("Message saved; chat preview did not update:",error);}
}
function initializeUniversalSearch() {
    $("#universalSearchInput")?.addEventListener("input",event=>{
      clearTimeout(universalSearchTimer);
      const value=event.target.value;
      universalSearchTimer=setTimeout(()=>renderUniversalSearch(value),250);
    });
    $("#universalSearchResults")?.addEventListener("click",async event=>{
      const userButton=event.target.closest("[data-public-user]");
      if(userButton){try{await openPublicUserProfile(userButton.dataset.publicUser);}catch(e){$("#universalSearchResults").insertAdjacentHTML("beforeend",'<p class="dm-status">'+escapeHTML(e.message)+'</p>');}return;}
      const itemButton=event.target.closest("[data-universal-item]");
      if(itemButton){showItemDetails(itemButton.dataset.universalItem);return;}
    });
    $("#publicProfileBack")?.addEventListener("click",()=>{$("#publicUserProfile")?.classList.add("hidden");$("#universalSearchResults")?.classList.remove("hidden");});
    $("#publicProfileMessage")?.addEventListener("click",()=>{if(activeUserChatPeer)openUserPrivateChat(activeUserChatPeer).catch(e=>$("#userChatStatus").textContent=e.message);});
    $("#userChatsToggle")?.addEventListener("click",()=>showSupportBoardWithInbox());
    $("#userChatsList")?.addEventListener("click",async event=>{
      const b=event.target.closest("[data-open-user-chat]");if(!b)return;
      const uid=b.dataset.peerUid;if(!uid)return;
      try{
        const snap=await getDoc(doc(db,"users",uid));
        const p=snap.exists()?snap.data():{};
        await openUserPrivateChat({uid,username:p.username||"player",displayName:p.displayName||b.dataset.peerName||"Player"});
      }catch(e){$("#userChatsList").insertAdjacentHTML("beforeend",'<p class="dm-status">'+escapeHTML(e.message)+'</p>');}
    });
    $("#userChatBack")?.addEventListener("click",()=>{$("#userPrivateChat")?.classList.add("hidden");$("#userChatsInbox")?.classList.remove("hidden");loadUserChatsInbox();});
    $("#userChatForm")?.addEventListener("submit",async event=>{
      event.preventDefault();const input=$("#userChatInput"),button=event.currentTarget.querySelector("button"),status=$("#userChatStatus"),value=input.value.trim();
      if(!value)return;button.disabled=true;button.textContent="Sending...";
      try{await sendUserPrivateMessage(value);input.value="";if(status)status.textContent="Private message sent.";}
      catch(e){console.error("User private message failed:",e);if(status)status.textContent=getDMErrorMessage(e);}
      finally{button.disabled=false;button.textContent="Send";}
    });
}

function showProfile(user = auth.currentUser) {
    if (!user) return openAuthModal("signin");
    hideMainViews();
    $("#profileSection")?.classList.remove("hidden");
    $("#bottomNav")?.classList.remove("hidden");
    setActiveBottomTab("profile");
    const display = user.displayName || user.email?.split("@")[0] || "Gamer";
    $("#profileName").textContent = display;
    $("#profileEmail").textContent = user.email || "Email not available";
    $("#profileInitial").textContent = display.trim().charAt(0).toUpperCase() || "G";
    const profileCoinBalance = $("#profileCoinBalance");
    if (profileCoinBalance) profileCoinBalance.textContent = currentCoinBalance.toLocaleString();
    window.scrollTo({ top: 0, behavior: "smooth" });
}

async function performSignOut() {
    try {
        await signOut(auth);
        setStatus($("#authStatus"), "");
        closeAuthModal();
    } catch (error) {
        console.error("Sign-out failed:", error);
        uiNotice("Unable to sign out. Please try again.");
    }
}

function renderItemCard(item, typeLabel) {
    const id = String(item.id || "");
    const name = item.name || item.title || item.gameName || "Untitled";
    const description = item.description || "Explore this item on UIKIMODDER.";
    const image = item.imageUrl || item.iconUrl || item.thumbnail || item.image || "";
    const category = typeLabel === "APP" ? "App" : (item.category || "Other");
    const coinCost = Math.max(0, Math.floor(Number(item.coinCost) || 0));
    const priceBadge = coinCost > 0
        ? '<span class="coin-price-badge is-paid"><span aria-hidden="true">✦</span> ' + coinCost.toLocaleString() + ' COINS</span>'
        : '<span class="coin-price-badge is-free">FREE</span>';
    const art = image
        ? '<img src="' + escapeHTML(image) + '" alt="' + escapeHTML(name) + '" loading="lazy" decoding="async">'
        : '<span aria-hidden="true">' + (typeLabel === "APP" ? "▦" : "🎮") + '</span>';
    const adminControls = isSuperAdmin()
        ? '<div class="game-admin-menu-wrap"><button type="button" class="game-admin-menu-trigger" aria-label="Game options" aria-expanded="false" data-game-menu="' + escapeHTML(id) + '">⋮</button><div class="game-admin-menu hidden" data-game-menu-panel="' + escapeHTML(id) + '"><button type="button" data-game-action="edit" data-game-id="' + escapeHTML(id) + '">Edit</button><button type="button" class="danger" data-game-action="delete" data-game-id="' + escapeHTML(id) + '">Delete</button></div></div>'
        : '<span class="game-card-arrow" aria-hidden="true">↗</span>';

    return '<article class="game-card game-list-card" data-item-id="' + escapeHTML(id) + '">' +
        '<div class="game-card-main" data-item-open="' + escapeHTML(id) + '" tabindex="0" role="button" aria-label="View details for ' + escapeHTML(name) + '">' +
        '<span class="game-art">' + art + '</span>' +
        '<span class="game-info"><span class="game-card-heading"><strong>' + escapeHTML(name) +
        '</strong>' + adminControls + '</span>' +
        '<span class="game-card-description">' + escapeHTML(description) + '</span>' +
        '<span class="game-bottom"><span class="category">' + escapeHTML(category) +
        '</span><span class="game-bottom-right">' + priceBadge + '<span class="details-hint">VIEW DETAILS&nbsp; ›</span></span></span></span></div></article>';
}
function renderGames() {
    const container = $("#gamesContainer");
    const empty = $("#emptyState");
    const count = $("#gameCount");
    if (!container || !empty) return;

    const term = ($("#searchInput")?.value || "").trim().toLowerCase();
    const filtered = allGames.filter((game) => {
        const name = String(game.name || game.title || game.gameName || "").toLowerCase();
        const description = String(game.description || "").toLowerCase();
        const category = String(game.category || "Other");
        const isGame = String(game.type || "game").toLowerCase() === "game";
        return isGame
            && (activeCategory === "All" || category.toLowerCase() === activeCategory.toLowerCase())
            && (!term || name.includes(term) || description.includes(term));
    });

    if (count) count.textContent = filtered.length + (filtered.length === 1 ? " Game" : " Games");
    container.innerHTML = filtered.map((game) => renderItemCard(game, "GAME")).join("");

    $("#retryGamesBtn")?.remove();
    empty.classList.toggle("hidden", filtered.length !== 0);
    if (!filtered.length) {
        const title = $("#emptyState h3");
        const message = $("#emptyState p");
        if (title) title.textContent = allGames.length ? "No Games Found" : "No Games Available Yet";
        if (message) message.textContent = allGames.length
            ? "Try another search or choose a different category."
            : "Our gaming collection is getting ready. Please check back soon!";
    }
}

async function loadGames() {
    const container = $("#gamesContainer");
    if (!container || container.dataset.loading === "true") return;

    container.dataset.loading = "true";
    const hasUsableContent = hasLoadedGames || allGames.length > 0;
    if (hasUsableContent) {
        // Keep the already-rendered collection visible while Firestore refreshes.
        renderGames();
        renderApps();
    } else {
        container.innerHTML = '<div class="games-loading"><span class="loading-spinner"></span><p>Loading your game collection...</p></div>';
        $("#emptyState")?.classList.add("hidden");
    }

    try {
        const snapshot = await getDocs(collection(db, "games"));
        allGames = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
            .filter((game) => game.active !== false && game.published !== false);
        hasLoadedGames = true;

        try {
            // Cache only public listing fields so the library can paint instantly next visit.
            const cacheSafeGames = allGames.map((game) => ({
                id: game.id,
                name: game.name || game.title || game.gameName || "Untitled",
                title: game.title || "",
                gameName: game.gameName || "",
                description: game.description || "",
                category: game.category || "Other",
                type: game.type || "game",
                imageUrl: game.imageUrl || "",
                iconUrl: game.iconUrl || "",
                thumbnail: game.thumbnail || "",
                image: game.image || "",
                downloadUrl: game.downloadUrl || "",
                packageStorageUrl: game.packageStorageUrl || "",
                fileName: game.fileName || "",
                fileSize: Number(game.fileSize || 0),
                coinCost: Math.max(0, Math.floor(Number(game.coinCost) || 0)),
                storagePath: game.storagePath || "",
                storageBucket: game.storageBucket || "uikimodder-files",
                active: game.active !== false,
                published: game.published !== false
            }));
            localStorage.setItem(GAME_CACHE_KEY, JSON.stringify(cacheSafeGames));
        } catch (cacheError) {
            console.warn("UIKIMODDER game cache could not be saved:", cacheError);
        }

        renderGames();
        renderApps();
    } catch (error) {
        console.error("Could not load games from Firestore:", error);
        if (!hasUsableContent) {
            container.innerHTML = "";
            allGames = [];
            const empty = $("#emptyState");
            empty?.classList.remove("hidden");
            if ($("#emptyState h3")) $("#emptyState h3").textContent =
                error.code === "permission-denied" ? "Game Library Access Blocked" : "Games Could Not Load";
            if ($("#emptyState p")) $("#emptyState p").textContent =
                error.code === "permission-denied"
                    ? "Firebase Firestore rules are blocking this account from reading the games collection. The library needs public or signed-in read permission."
                    : "Connection to the game library failed. Please try again.";
            if (!$("#retryGamesBtn")) {
                const retry = document.createElement("button");
                retry.id = "retryGamesBtn";
                retry.className = "retry-games-btn";
                retry.type = "button";
                retry.textContent = "TRY AGAIN";
                retry.addEventListener("click", () => {
                    container.dataset.loading = "false";
                    loadGames();
                });
                $("#emptyState")?.append(retry);
            }
        }
    } finally {
        container.dataset.loading = "false";
    }
}

async function chooseOptionalFile(accept, label) {
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = accept;
        input.style.position = "fixed";
        input.style.left = "-10000px";
        document.body.append(input);
        input.addEventListener("change", () => {
            const file = input.files?.[0] || null;
            input.remove();
            resolve(file);
        }, { once: true });
        input.addEventListener("cancel", () => {
            input.remove();
            resolve(null);
        }, { once: true });
        input.click();
    });
}

async function adminEditGame(item) {
    if (!isSuperAdmin()) throw new Error("Only the Super Admin can edit games.");
    const name = await uiPrompt("Game / App name:", item.name || item.title || "", "Edit listing");
    if (name === null) return;
    if (!name.trim()) { uiNotice("Name cannot be empty."); return; }
    const description = await uiPrompt("Description:", item.description || "", "Edit description");
    if (description === null) return;
    const category = await uiPrompt("Category (Action, Adventure, Racing, Puzzle, Other):", item.category || "Other", "Choose category");
    if (category === null) return;
    const coinCostText = await uiPrompt("Coin price (0 = free):", String(Math.max(0, Math.floor(Number(item.coinCost) || 0))), "Set coin price");
    if (coinCostText === null) return;
    const coinCost = Number(coinCostText);
    if (!Number.isSafeInteger(coinCost) || coinCost < 0 || coinCost > 1000000) { uiNotice("Enter a whole number from 0 to 1,000,000."); return; }
    const allowed = ["Action", "Adventure", "Racing", "Puzzle", "Other"];
    if (!allowed.includes(category.trim())) { uiNotice("Please enter a valid category."); return; }

    const replaceIcon = await uiConfirm("Do you also want to replace the game icon? Cancel keeps the current icon.", "Replace game icon?");
    let iconFile = null;
    if (replaceIcon) iconFile = await chooseOptionalFile("image/*", "Choose game icon");
    if (replaceIcon && !iconFile) return;
    if (iconFile && (!iconFile.type.startsWith("image/") || iconFile.size > 10 * 1024 * 1024)) {
        throw new Error("Choose an image no larger than 10 MB.");
    }

    let replacePackage = await uiConfirm("Do you also want to replace the game package file? Cancel keeps the current package.", "Replace game package?");
    if (coinCost > 0 && (item.storageBucket !== "uikimodder-paid-files" || !item.storagePath) && !replacePackage) {
        uiNotice("To make this item paid, its package must be re-uploaded into protected storage. Select a package file in the next step.");
        replacePackage = true;
    }
    let packageFile = null;
    if (replacePackage) packageFile = await chooseOptionalFile("*/*", "Choose game package");
    if (replacePackage && !packageFile) return;
    if (packageFile && packageFile.size > 50 * 1024 * 1024) {
        throw new Error("The package must be 50 MB or smaller.");
    }

    const updates = {
        name: name.trim(),
        description: description.trim(),
        category: category.trim(),
        coinCost,
        updatedAt: serverTimestamp(),
        updatedBy: auth.currentUser.uid
    };
    const uploadFiles = [];
    if (iconFile) uploadFiles.push({ kind: "icon", name: iconFile.name, size: iconFile.size });
    if (packageFile) uploadFiles.push({ kind: "package", name: packageFile.name, size: packageFile.size, bucket: coinCost>0 ? "uikimodder-paid-files" : "uikimodder-files" });
    let oldPathsToRemove = [];

    if (uploadFiles.length) {
        const signedBatch = await createSignedUploadBatch(uploadFiles, "edit");
        const tasks = signedBatch.uploads.map((entry) => {
            const file = entry.kind === "icon" ? iconFile : packageFile;
            return uploadFileWithProgress(file, entry, file.name);
        });
        const urls = await Promise.all(tasks);
        for (let i = 0; i < signedBatch.uploads.length; i++) {
            const entry = signedBatch.uploads[i];
            if (entry.kind === "icon") {
                updates.imageUrl = urls[i];
                updates.iconFileName = iconFile.name;
                const oldIconPath = getSupabaseObjectPath(item.imageUrl);
                if (oldIconPath) oldPathsToRemove.push(oldIconPath);
            } else {
                updates.downloadUrl = entry.bucket==="uikimodder-files" ? urls[i] : "";
                updates.packageStorageUrl = entry.bucket==="uikimodder-files" ? urls[i] : "";
                updates.storageProvider = "supabase";
                updates.storageBucket = entry.bucket;
                updates.storagePath = entry.path;
                updates.fileName = packageFile.name;
                updates.fileSize = packageFile.size;
                if (item.storagePath) oldPathsToRemove.push(item.storagePath);
            }
        }
    }

    await updateDoc(doc(db, "games", item.id), updates);
    Object.assign(item, updates, { updatedAt: new Date() });
    try { localStorage.setItem(GAME_CACHE_KEY, JSON.stringify(allGames)); } catch {}
    renderGames();
    renderApps();
    if (oldPathsToRemove.length) await cleanupSupabaseUploads([...new Set(oldPathsToRemove)]);
    uiNotice("Game updated successfully.");
}

function getSupabaseObjectPath(url) {
    const marker = "/storage/v1/object/public/uikimodder-files/";
    const value = String(url || "");
    const index = value.indexOf(marker);
    if (index < 0) return "";
    return value.slice(index + marker.length).split("/").map((part) => {
        try { return decodeURIComponent(part); } catch { return part; }
    }).join("/");
}

async function adminDeleteGame(item) {
    if (!isSuperAdmin()) throw new Error("Only the Super Admin can delete games.");
    if (!(await uiConfirm('Delete "' + (item.name || item.title || "this item") + '" permanently? This cannot be undone.', "Delete listing?"))) return;
    const paths = [String(item.storagePath || ""), getSupabaseObjectPath(item.imageUrl)]
        .filter((path) => path && path.startsWith("published/" + auth.currentUser.uid + "/"));
    await deleteDoc(doc(db, "games", item.id));
    allGames = allGames.filter((entry) => entry.id !== item.id);
    try { localStorage.setItem(GAME_CACHE_KEY, JSON.stringify(allGames)); } catch {}
    renderGames();
    renderApps();
    if (paths.length) await cleanupSupabaseUploads([...new Set(paths)], true);
    uiNotice("Game deleted from the library and its stored files were removed.");
}
function initializeGameControls() {
    ["#gamesContainer", "#appsContainer"].forEach((selector) => {
        const container = $(selector);
        container?.addEventListener("click", async (event) => {
            const menuTrigger = event.target.closest("[data-game-menu]");
            if (menuTrigger) {
                event.preventDefault();
                event.stopPropagation();
                const id = menuTrigger.dataset.gameMenu;
                const panel = container.querySelector('[data-game-menu-panel="' + CSS.escape(id) + '"]');
                const willOpen = panel?.classList.contains("hidden");
                container.querySelectorAll(".game-admin-menu").forEach((menu) => menu.classList.add("hidden"));
                container.querySelectorAll("[data-game-menu]").forEach((button) => button.setAttribute("aria-expanded", "false"));
                if (panel && willOpen) {
                    panel.classList.remove("hidden");
                    menuTrigger.setAttribute("aria-expanded", "true");
                }
                return;
            }
            const actionButton = event.target.closest("[data-game-action]");
            if (actionButton) {
                event.preventDefault();
                event.stopPropagation();
                const item = allGames.find((entry) => String(entry.id) === String(actionButton.dataset.gameId));
                if (!item) return;
                const action = actionButton.dataset.gameAction;
                container.querySelectorAll(".game-admin-menu").forEach((menu) => menu.classList.add("hidden"));
                try {
                    actionButton.disabled = true;
                    if (action === "edit") await adminEditGame(item);
                    if (action === "delete") await adminDeleteGame(item);
                } catch (error) {
                    console.error("Admin game action failed:", error);
                    uiNotice("Action failed: " + (error.message || "Please try again."));
                } finally {
                    actionButton.disabled = false;
                }
                return;
            }
            const openButton = event.target.closest("[data-item-open]");
            if (openButton) showItemDetails(openButton.dataset.itemOpen);
        });
        container?.addEventListener("keydown", (event) => {
            const openButton = event.target.closest("[data-item-open]");
            if (openButton && (event.key === "Enter" || event.key === " ")) {
                event.preventDefault();
                showItemDetails(openButton.dataset.itemOpen);
            }
        });
    });
    document.addEventListener("click", (event) => {
        if (event.target.closest(".game-admin-menu-wrap")) return;
        document.querySelectorAll(".game-admin-menu").forEach((menu) => menu.classList.add("hidden"));
        document.querySelectorAll("[data-game-menu]").forEach((button) => button.setAttribute("aria-expanded", "false"));
    });
    $("#searchInput")?.addEventListener("input", renderGames);
    document.querySelectorAll(".category-btn").forEach((button) => {
        button.addEventListener("click", () => {
            activeCategory = button.dataset.category || "All";
            document.querySelectorAll(".category-btn").forEach((item) =>
                item.classList.toggle("active", item === button));
            renderGames();
        });
    });
}


async function makeUploadOptimizedIcon(file) {
    if (!("createImageBitmap" in window)) return file;
    const bitmap = await createImageBitmap(file);
    try {
        const maxSide = 512;
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) return file;
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.72));
        if (!blob || blob.size >= file.size) return file;
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", {
            type: "image/webp",
            lastModified: Date.now()
        });
    } finally {
        bitmap.close?.();
    }
}

async function createSignedUploadBatch(files, action = "upload", itemType = "game", coinCost = 0) {
    const user = auth.currentUser;
    if (!user) throw new Error("Please sign in again before uploading.");
    const token = await user.getIdToken();
    const { data, error } = await supabase.functions.invoke("create-game-upload", {
        body: { files, action, itemType, coinCost },
        headers: { Authorization: "Bearer " + token }
    });
    if (error) {
        let detail = "";
        try {
            const response = error.context;
            if (response && typeof response.clone === "function") {
                const payload = await response.clone().json();
                detail = payload?.error || payload?.message || "";
            }
        } catch {
            // Keep the SDK error as a fallback when the response is not JSON.
        }
        throw new Error(detail || error.message || "Could not prepare the secure upload.");
    }
    if (!data?.ok || !Array.isArray(data.uploads)) {
        throw new Error(data?.error || "The upload service returned an invalid response.");
    }
    return data;
}

function uploadFileWithProgress(file, signedUpload, label, onProgress) {
    return new Promise((resolve, reject) => {
        // Use the documented Storage REST signed-upload endpoint directly.
        // This avoids SDK FileBody/Buffer adapters that can fail on Android.
        const encodedPath = signedUpload.path.split("/").map(encodeURIComponent).join("/");
        const endpoint = "https://netztjoroixlbqntbnxi.supabase.co/storage/v1/object/upload/sign/" +
            (signedUpload.bucket || "uikimodder-files") + "/" + encodedPath +
            "?token=" + encodeURIComponent(signedUpload.token);

        const request = new XMLHttpRequest();
        request.open("PUT", endpoint, true);
        request.setRequestHeader("apikey", SUPABASE_PUBLISHABLE_KEY);
        request.setRequestHeader("Content-Type", file.type || "application/octet-stream");
        request.setRequestHeader("x-upsert", "false");
        request.timeout = 180000;

        request.upload.addEventListener("progress", (event) => {
            if (onProgress && event.lengthComputable) {
                onProgress(event.loaded, event.total);
            }
        });

        request.addEventListener("load", () => {
            if (request.status >= 200 && request.status < 300) {
                if (onProgress) onProgress(file.size, file.size);
                resolve(signedUpload.publicUrl);
                return;
            }

            let detail = request.responseText || "Storage rejected the upload.";
            try {
                const payload = JSON.parse(detail);
                detail = payload.message || payload.error || payload.msg || detail;
            } catch {
                // Keep the plain-text server response.
            }
            reject(new Error(label + " upload failed (" + request.status + "): " + detail));
        });

        request.addEventListener("error", () => {
            reject(new Error(label + " upload failed: Network or CORS error while sending the file."));
        });
        request.addEventListener("timeout", () => {
            reject(new Error(label + " upload failed: Upload timed out. Check the connection and try again."));
        });
        request.addEventListener("abort", () => {
            reject(new Error(label + " upload failed: Upload was cancelled."));
        });

        // Send the actual browser File bytes; do not convert to Buffer, Readable,
        // FormData, or a Node stream.
        request.send(file);
    });
}

async function cleanupSupabaseUploads(paths, strict = false) {
    if (!paths?.length || !auth.currentUser) return;
    try {
        const token = await auth.currentUser.getIdToken();
        await supabase.functions.invoke("create-game-upload", {
            body: { action: "cleanup", paths },
            headers: { Authorization: "Bearer " + token }
        });
    } catch (error) {
        console.warn("Could not clean up uploaded objects:", error);
        if (strict) throw error;
    }
}

function initializeNavigation() {
    $("#retryPublishBtn")?.addEventListener("click", async () => {
        if (!pendingGameRecord) {
            setStatus($("#uploadStatus"), "There is no pending game record to publish.", true);
            return;
        }
        const retryButton = $("#retryPublishBtn");
        retryButton.disabled = true;
        retryButton.textContent = "SAVING...";
        try {
            await addDoc(collection(db, "games"), pendingGameRecord);
            pendingGameRecord = null;
            retryButton.classList.add("hidden");
            $("#uploadForm")?.reset();
            $("#gameIconPreview")?.classList.add("hidden");
            setStatus($("#uploadStatus"), "Published successfully! Your game is now in the UIKIMODDER library.");
            await loadGames();
            renderApps();
        } catch (error) {
            console.error("Retry Firestore publish failed:", error);
            setStatus($("#uploadStatus"),
                "Firestore still rejected the record (" + (error.code || error.message) +
                "). Check that the latest Firestore rules are published.",
                true
            );
        } finally {
            retryButton.disabled = false;
            retryButton.textContent = "RETRY PUBLISH";
        }
    });

    $("#detailBackBtn")?.addEventListener("click", returnFromItemDetails);
    $("#detailDownloadBtn")?.addEventListener("click", handleItemDownload);
    $("#coinOpen")?.addEventListener("click", showCoins);
    $("#profileCoinOpen")?.addEventListener("click", showCoins);
    $("#giftRedeemBtn")?.addEventListener("click", redeemGiftCode);
    $("#giftCreateBtn")?.addEventListener("click", createGiftCode);
    $("#giftAdminToggle")?.addEventListener("click", () => { const panel=$("#giftAdminPanel"); if(panel){panel.classList.toggle("hidden"); $("#giftAdminToggle").textContent=panel.classList.contains("hidden")?"＋ CREATE GIFT CODE":"− CLOSE GIFT CODE";} });
    $("#creatorAssignBtn")?.addEventListener("click", async () => {
        if(!isSuperAdmin()) return;
        const username=String($("#creatorUid")?.value||"").trim().toLowerCase();
        const status=$("#creatorManageStatus"),button=$("#creatorAssignBtn");
        if(!/^[a-z0-9_]{3,20}$/.test(username)){if(status)status.textContent="Enter a valid username.";return;}
        button.disabled=true;
        if(status)status.textContent="Finding account...";
        try{
            const usernameSnap=await getDoc(doc(db,"usernames",username));
            if(!usernameSnap.exists()){if(status)status.textContent="No account found with that username.";return;}
            const uid=usernameSnap.data().uid;
            if(!uid||uid===auth.currentUser?.uid){if(status)status.textContent="Boss account already has full access.";return;}
            await setDoc(doc(db,"admins",uid),{active:true,role:"content_creator",createdAt:serverTimestamp(),createdBy:auth.currentUser.uid},{merge:true});
            if(status)status.textContent="Content Creator access assigned to @"+username+".";
            $("#creatorUid").value="";
        }catch(error){if(status)status.textContent=error.message||"Could not assign this role.";}
        finally{button.disabled=false;}
    });
    $("#creatorRemoveBtn")?.addEventListener("click", async () => {
        if(!isSuperAdmin()) return;
        const username=String($("#creatorUid")?.value||"").trim().toLowerCase();
        const status=$("#creatorManageStatus"),button=$("#creatorRemoveBtn");
        if(!/^[a-z0-9_]{3,20}$/.test(username)){if(status)status.textContent="Enter the creator's username.";return;}
        if(!await uiConfirm("Remove Content Creator access from @"+username+"?", "Remove creator access?"))return;
        button.disabled=true;
        if(status)status.textContent="Finding creator account...";
        try{
            const usernameSnap=await getDoc(doc(db,"usernames",username));
            if(!usernameSnap.exists()){if(status)status.textContent="No account found with that username.";return;}
            await deleteDoc(doc(db,"admins",usernameSnap.data().uid));
            if(status)status.textContent="Creator access removed from @"+username+".";
            $("#creatorUid").value="";
        }catch(error){if(status)status.textContent=error.message||"Could not remove this role.";}
        finally{button.disabled=false;}
    });
    $("#loginOpen")?.addEventListener("click", () => openAuthModal("signin"));
    $("#signupOpen")?.addEventListener("click", () => openAuthModal("signup"));
    $("#exploreBtn")?.addEventListener("click", showStore);
    $("#closeModal")?.addEventListener("click", closeAuthModal);
    $(".modal-overlay")?.addEventListener("click", closeAuthModal);

    document.querySelectorAll(".auth-tab").forEach((tab) => {
        tab.addEventListener("click", () => setAuthMode(tab.dataset.mode));
    });

    $("#logoutBtn")?.addEventListener("click", performSignOut);
    $("#profileSignout")?.addEventListener("click", performSignOut);

    $("#gameIcon")?.addEventListener("change", (event) => {
        const selected = event.currentTarget.files?.[0];
        const preview = $("#gameIconPreview");
        const image = $("#gameIconPreviewImage");
        const fileName = $("#gameIconFileName");
        if (!selected || !selected.type.startsWith("image/")) {
            preview?.classList.add("hidden");
            if (event.currentTarget.files?.length) event.currentTarget.value = "";
            return;
        }
        if (selected.size > 10 * 1024 * 1024) {
            setStatus($("#uploadStatus"), "The game icon image must be 10 MB or smaller.", true);
            event.currentTarget.value = "";
            preview?.classList.add("hidden");
            return;
        }
        if (image) image.src = URL.createObjectURL(selected);
        if (fileName) fileName.textContent = selected.name;
        preview?.classList.remove("hidden");
    });

    $("#uploadForm")?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const user = auth.currentUser;
        if (!user || (!isSuperAdmin(user) && !currentUserIsCreator)) {
            setStatus($("#uploadStatus"), "Content Creator permission required.", true);
            return;
        }

        const name = $("#gameName")?.value.trim();
        const description = $("#gameDescription")?.value.trim();
        const category = $("#gameCategory")?.value;
        const itemType = currentUserIsCreator && !isSuperAdmin(user) ? "game" : ($("#itemType")?.value || "game");
        if (currentUserIsCreator && !isSuperAdmin(user) && itemType !== "game") {
            setStatus($("#uploadStatus"), "Content Creators can upload games only.", true);
            return;
        }
        const coinCost=currentUserIsCreator && !isSuperAdmin(user) ? 0 : Math.floor(Number($("#coinCost")?.value||0));
        if(!Number.isSafeInteger(coinCost)||coinCost<0||coinCost>1000000){setStatus($("#uploadStatus"),"Enter a valid coin price from 0 to 1,000,000.",true);return;}
        const iconFile = $("#gameIcon")?.files?.[0];
        const file = $("#gameFile")?.files?.[0];
        if (!name || !description || !category || !iconFile) {
            setStatus($("#uploadStatus"), "Please complete the game details and select a game icon.", true);
            return;
        }
        if (!file) {
            setStatus($("#uploadStatus"), "Please select a game package file.", true);
            return;
        }
        if (!iconFile.type.startsWith("image/")) {
            setStatus($("#uploadStatus"), "Please select an image file for the game icon.", true);
            return;
        }
        if (iconFile.size > 10 * 1024 * 1024) {
            setStatus($("#uploadStatus"), "The game icon image must be 10 MB or smaller.", true);
            return;
        }
        if (file && file.size > 50 * 1024 * 1024) {
            setStatus($("#uploadStatus"), "Supabase Free storage supports files up to 50 MB. Use an external download link for larger packages.", true);
            return;
        }

        const button = $("#uploadBtn");
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        button.textContent = "UPLOADING...";
        $("#uploadProgress")?.classList.remove("hidden");
        if ($("#uploadProgressFill")) $("#uploadProgressFill").style.width = "0%";
        if ($("#uploadProgressText")) $("#uploadProgressText").textContent = "0%";
        setStatus($("#uploadStatus"), "Preparing your game files...");
        let createdPaths = [];
        let filesUploaded = false;
        try {
            const optimizedIcon = await makeUploadOptimizedIcon(iconFile);
            const uploadFiles = [{ kind: "icon", name: optimizedIcon.name, size: optimizedIcon.size }];
            uploadFiles.push({ kind: "package", name: file.name, size: file.size, bucket: coinCost>0 ? "uikimodder-paid-files" : "uikimodder-files" });

            setStatus($("#uploadStatus"), "Preparing secure Supabase upload...");
            const signedBatch = await createSignedUploadBatch(uploadFiles, "upload", itemType, coinCost);
            createdPaths = signedBatch.uploads.map((item) => item.path);
            const iconUpload = signedBatch.uploads.find((item) => item.kind === "icon");
            const packageUpload = signedBatch.uploads.find((item) => item.kind === "package");
            if (!iconUpload || !packageUpload) {
                throw new Error("The upload service did not return all required upload permissions.");
            }

            let iconProgress = 0;
            let packageProgress = 0;
            const totalBytes = optimizedIcon.size + file.size;
            const progressFill = $("#uploadProgressFill");
            const progressText = $("#uploadProgressText");
            const updateCombinedProgress = () => {
                const transferred = iconProgress + packageProgress;
                const percent = totalBytes ? Math.min(100, Math.round((transferred / totalBytes) * 100)) : 0;
                if (progressFill) progressFill.style.width = percent + "%";
                if (progressText) progressText.textContent = percent + "%";
                setStatus($("#uploadStatus"), "Uploading to Supabase — " + percent + "% complete.");
            };

            setStatus($("#uploadStatus"), file
                ? "Uploading game icon and package to Supabase in parallel..."
                : "Uploading game icon to Supabase...");
            const uploadTasks = [
                uploadFileWithProgress(optimizedIcon, iconUpload, "Game icon", (bytes) => {
                    iconProgress = bytes;
                    updateCombinedProgress();
                })
            ];
            if (packageUpload) {
                uploadTasks.push(uploadFileWithProgress(file, packageUpload, "Game package", (bytes) => {
                    packageProgress = bytes;
                    updateCombinedProgress();
                }));
            }
            const uploadedUrls = await Promise.all(uploadTasks);
            const iconUrl = uploadedUrls[0];
            const packageDownloadUrl = uploadedUrls[1];
            filesUploaded = true;

            if (progressFill) progressFill.style.width = "100%";
            if (progressText) progressText.textContent = "100%";
            setStatus($("#uploadStatus"), "Saving game details to the library...");
            const itemId = signedBatch.itemId;
            pendingGameRecord = {
                name, description, category, type: itemType,
                downloadUrl: packageUpload.bucket==="uikimodder-files" ? packageDownloadUrl : "",
                packageStorageUrl: packageUpload.bucket==="uikimodder-files" ? packageDownloadUrl : "",
                storageProvider: "supabase",
                storageBucket: packageUpload.bucket,
                storagePath: packageUpload.path,
                coinCost,
                imageUrl: iconUrl,
                iconFileName: iconFile.name,
                fileName: file.name,
                fileSize: file.size,
                active: true, published: true, createdBy: user.uid,
                createdAt: serverTimestamp()
            };
            await addDoc(collection(db, "games"), pendingGameRecord);
            pendingGameRecord = null;
            $("#retryPublishBtn")?.classList.add("hidden");
            $("#uploadForm").reset();
            $("#gameIconPreview")?.classList.add("hidden");
            if ($("#uploadProgressFill")) $("#uploadProgressFill").style.width = "100%";
            if ($("#uploadProgressText")) $("#uploadProgressText").textContent = "100%";
            setStatus($("#uploadStatus"), "Published successfully! The download button is ready on UIKIMODDER.");
            await loadGames();
            renderApps();
        } catch (error) {
            console.error("Game upload failed:", error);
            const reason = error.message || error.code || "Unknown error";
            if (pendingGameRecord && filesUploaded) {
                // Storage upload succeeded. Keep the objects and allow a metadata-only retry
                // after the Firebase Firestore rules have been published.
                $("#retryPublishBtn")?.classList.remove("hidden");
                setStatus($("#uploadStatus"),
                    "Files uploaded successfully, but Firestore blocked the game record (" +
                    (error.code || reason) +
                    "). Publish the latest firestore.rules, then tap RETRY PUBLISH. Your files are محفوظ and will not be uploaded again.",
                    true
                );
            } else {
                await cleanupSupabaseUploads(createdPaths);
                setStatus($("#uploadStatus"), "Upload failed: " + reason, true);
            }
        } finally {
            button.disabled = false;
            button.removeAttribute("aria-busy");
            button.textContent = "UPLOAD GAME +";
        }
    });

    document.querySelectorAll(".bottom-nav-item").forEach((button) => {
        button.addEventListener("click", () => {
            const view = button.dataset.view;
            if (view === "games") showStore();
            if (view === "apps") showApps();
            if (view === "ai") showAI();
            if (view === "profile") showProfile();
            if (view === "coins") showCoins();
            if (view === "support") showSupportBoard();
            if (view === "upload") showAdminUpload();
            if (view === "search") {
                showPeopleSearch();
                window.setTimeout(() => $("#universalSearchInput")?.focus(), 250);
            }
        });
    });

    document.querySelectorAll('.nav-links a[href="#home"]').forEach((link) => {
        link.addEventListener("click", (event) => {
            event.preventDefault();
            hideMainViews();
            $("#supportSection")?.classList.add("hidden");
            $("#bottomNav")?.classList.add("hidden");
            $(".hero-section")?.classList.remove("hidden");
            $(".hero-section")?.scrollIntoView({ behavior: "smooth" });
        });
    });

    document.querySelectorAll('.nav-links a[href="#storeSection"], .nav-links a[href="#categories"]').forEach((link) => {
        link.addEventListener("click", (event) => {
            event.preventDefault();
            showStore();
            if (link.getAttribute("href") === "#categories") {
                $("#categories")?.scrollIntoView({ behavior: "smooth", block: "center" });
            }
        });
    });
}

function initializeAuthentication() {
    $("#authForm")?.addEventListener("submit", async (event) => {
        event.preventDefault();

        const form = event.currentTarget;
        const mode = form.dataset.mode || "signin";
        const email = $("#email")?.value.trim();
        const password = $("#password")?.value ?? "";
        const displayName = $("#displayName")?.value.trim();
        const usernameInput = String($("#username")?.value || "").trim();
        const username = usernameInput.toLowerCase();
        const submit = $("#authSubmit");
        const status = $("#authStatus");

        if (!email || !password) {
            setStatus(status, "Please enter your email address and password.", true);
            return;
        }

        if (mode === "signup" && !displayName) {
            setStatus(status, "Please enter your name.", true);
            return;
        }
        if (mode === "signup" && !/^[a-zA-Z0-9_]{3,20}$/.test(usernameInput)) {
            setStatus(status, "Username must be 3–20 characters using letters, numbers, or underscore.", true);
            return;
        }

        submit.disabled = true;
        submit.setAttribute("aria-busy", "true");
        submit.innerHTML = '<span class="button-spinner" aria-hidden="true"></span>' +
            (mode === "signup" ? "ACCOUNT CREATING..." : "SIGNING IN..."); 
        status?.classList.add("status-loading");
        setStatus(status, mode === "signup" ? "Account creating... Please wait." : "Signing in securely...");

        try {
            if (mode === "signup") {
                const credential = await createUserWithEmailAndPassword(auth, email, password);
                try {
                    const usernameRef = doc(db, "usernames", username);
                    const profileRef = doc(db, "users", credential.user.uid);
                    await runTransaction(db, async (transaction) => {
                        const usernameSnap = await transaction.get(usernameRef);
                        if (usernameSnap.exists()) throw new Error("That username is already taken. Please choose another one.");
                        transaction.set(usernameRef, { uid: credential.user.uid, username: usernameInput });
                        transaction.set(profileRef, { uid: credential.user.uid, username: usernameInput, displayName, createdAt: serverTimestamp() });
                    });
                    await updateProfile(credential.user, { displayName });
                } catch (profileError) {
                    try { await deleteUser(credential.user); } catch (cleanupError) { console.error("Could not clean up incomplete signup:", cleanupError); }
                    throw profileError;
                }
                setStatus(status, "Account created successfully! Welcome to UIKIMODDER.");
            } else {
                await signInWithEmailAndPassword(auth, email, password);
                setStatus(status, "Signed in successfully. Welcome back!");
            }

            form.reset();
            window.setTimeout(closeAuthModal, 700);
        } catch (error) {
            console.error("Firebase authentication error:", error);
            const messages = {
                "auth/email-already-in-use": "An account with this email already exists. Please sign in instead.",
                "auth/invalid-email": "Please enter a valid email address.",
                "auth/weak-password": "Your password must be at least 6 characters long.",
                "auth/user-not-found": "No account was found with this email address. Please create an account first.",
                "auth/wrong-password": "The password is incorrect.",
                "auth/invalid-credential": "The email address or password is incorrect.",
                "auth/too-many-requests": "Too many attempts. Please try again later.",
                "auth/network-request-failed": "Please check your internet connection."
            };
            setStatus(status, messages[error.code] || error.message || "Authentication failed. Please try again.", true);
        } finally {
            submit.disabled = false;
            submit.removeAttribute("aria-busy");
            submit.textContent = mode === "signup" ? "CREATE ACCOUNT →" : "SIGN IN →";
            status?.classList.remove("status-loading");
        }
    });

    onAuthStateChanged(auth, async (user) => {
        const supportIsOpen = !$("#supportSection")?.classList.contains("hidden");
        const loggedIn = Boolean(user);

        $("#loginOpen")?.classList.toggle("hidden", loggedIn);
        $("#signupOpen")?.classList.toggle("hidden", loggedIn);
        $("#coinOpen")?.classList.toggle("hidden", !loggedIn);
        const canManageGiftCodes = isSuperAdmin(user);
        $("#giftAdminToggle")?.classList.toggle("hidden", !canManageGiftCodes);
        $("#giftAdminPanel")?.classList.add("hidden");
        $("#logoutBtn")?.classList.toggle("hidden", !loggedIn);
        $("#bottomNav")?.classList.toggle("hidden", !loggedIn || supportIsOpen);
        $("#accountWelcome")?.classList.toggle("hidden", !loggedIn);

        currentUserIsAdmin = isSuperAdmin(user);
        currentUserIsCreator = false;
        restoreCoinWalletCache(user);
        if(user) void refreshCoinWallet();
        const isBossAccount = isSuperAdmin(user);
        if (!user) { try { localStorage.removeItem(AI_SETTINGS_KEY); } catch {} }
        if (isBossAccount) {
            void ensureBossUsernameReservation(user).catch((error) => {
                console.error("Boss username reservation:", error);
                const status = $("#creatorManageStatus");
                if (status) status.textContent = error.message || "Could not reserve the Boss username.";
            });
        }
        $("#giftAdminToggle")?.classList.toggle("hidden", !isBossAccount);
        $("#giftAdminPanel")?.classList.add("hidden");
        $("#bossCreatorPanel")?.classList.toggle("hidden", !isBossAccount);
        $("#adminStudioTitle").innerHTML = isBossAccount ? 'Boss <span class="gradient-text">Studio.</span>' : 'Creator <span class="gradient-text">Studio.</span>';
        $("#adminStudioBadge").textContent = isBossAccount ? "✦ BOSS ACCESS" : "✦ CONTENT CREATOR";
        const bottomNav = $("#bottomNav");
        $("#adminUploadNav")?.classList.toggle("hidden", !isBossAccount);
        bottomNav?.classList.toggle("admin-mode", isBossAccount);
        if(user) void checkCurrentUserAdmin(user).then((allowed)=>{
            if(auth.currentUser?.uid!==user.uid)return;
            currentUserIsCreator=allowed;
            const canSeeUpload = isBossAccount || allowed;
            $("#adminUploadNav")?.classList.toggle("hidden", !canSeeUpload);
            // Give Content Creators the same single-row navigation layout as Boss.
            bottomNav?.classList.toggle("admin-mode", canSeeUpload);
            if(allowed && !isBossAccount) $("#adminStudioBadge").textContent="✦ CONTENT CREATOR";
            const typeLabel = document.querySelector('label[for="itemType"]');
            const typeSelect = $("#itemType");
            if(typeLabel) typeLabel.classList.toggle("hidden", allowed && !isBossAccount);
            if(typeSelect) {
                typeSelect.classList.toggle("hidden", allowed && !isBossAccount);
                if(allowed && !isBossAccount) typeSelect.value = "game";
            }
            const uploadTitle = document.querySelector("#adminSection .upload-card h3");
            const uploadDescription = document.querySelector("#adminSection .upload-card > p");
            if(uploadTitle) uploadTitle.textContent = allowed && !isBossAccount ? "Upload New Game" : "Upload New Game or App";
            if(uploadDescription) uploadDescription.textContent = allowed && !isBossAccount
                ? "Publish a game to the UIKIMODDER collection."
                : "Publish a game or app to your UIKIMODDER collection.";
            const packageHelp = $("#gameFileHelp");
            if(packageHelp) packageHelp.textContent = allowed && !isBossAccount
                ? "Select the game package from your device. Maximum 50 MB."
                : "Select the game or app package from your device. Maximum 50 MB.";
            const creatorOnly = allowed && !isBossAccount;
            const coinPriceLabel = document.querySelector('label[for="coinCost"]');
            const coinPriceInput = $("#coinCost");
            if(coinPriceLabel) coinPriceLabel.classList.toggle("hidden", creatorOnly);
            if(coinPriceInput) {
                coinPriceInput.classList.toggle("hidden", creatorOnly);
                if(creatorOnly) coinPriceInput.value = "0";
            }
            if(coinPriceInput?.nextElementSibling) coinPriceInput.nextElementSibling.classList.toggle("hidden", creatorOnly);
        }).catch((error)=>console.warn("Creator role refresh:",error));

        if (user) {
            console.log("Signed in:", user.email);
            document.documentElement.dataset.auth = "signed-in";
            const label = $("#accountWelcome");
            if (label) label.textContent = "Welcome back, " + (user.displayName || user.email?.split("@")[0] || "Gamer");
            if (supportIsOpen) showSupportBoard();
            else showStore(false);
        } else {
            bottomNav?.classList.remove("admin-mode");
            document.querySelector('label[for="coinCost"]')?.classList.remove("hidden");
            $("#coinCost")?.classList.remove("hidden");
            if($("#coinCost")?.nextElementSibling) $("#coinCost").nextElementSibling.classList.remove("hidden");
            document.documentElement.dataset.auth = "signed-out";
            allGames = [];
            if (supportIsOpen) {
                showSupportBoard();
            } else {
                hideMainViews();
                $("#bottomNav")?.classList.add("hidden");
                $(".hero-section")?.classList.remove("hidden");
            }
        }
    });
}

function initializeUploadSelects() {
    ["itemType", "gameCategory"].forEach((id) => {
        const select = document.getElementById(id);
        if (!select || select.dataset.customized === "true") return;
        select.dataset.customized = "true";
        const wrap = document.createElement("div");
        wrap.className = "uiki-select";
        wrap.dataset.selectId = id;
        select.parentNode.insertBefore(wrap, select);
        wrap.appendChild(select);
        select.classList.add("uiki-native-select");

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "uiki-select-trigger";
        trigger.setAttribute("aria-haspopup", "listbox");
        trigger.setAttribute("aria-expanded", "false");
        const label = document.createElement("span");
        label.className = "uiki-select-value";
        const arrow = document.createElement("span");
        arrow.className = "uiki-select-chevron";
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = "⌄";
        trigger.append(label, arrow);

        const menu = document.createElement("div");
        menu.className = "uiki-select-menu hidden";
        menu.setAttribute("role", "listbox");
        menu.tabIndex = -1;
        Array.from(select.options).forEach((option) => {
            const item = document.createElement("button");
            item.type = "button";
            item.className = "uiki-select-option";
            item.textContent = option.textContent.trim();
            item.setAttribute("role", "option");
            item.setAttribute("aria-selected", option.value === select.value ? "true" : "false");
            item.disabled = option.disabled;
            item.addEventListener("click", () => {
                select.value = option.value;
                select.dispatchEvent(new Event("change", { bubbles: true }));
                sync();
                close();
            });
            menu.appendChild(item);
        });
        wrap.append(trigger, menu);

        function sync() {
            const chosen = select.options[select.selectedIndex];
            label.textContent = chosen ? chosen.textContent.trim() : "Choose an option";
            label.classList.toggle("is-placeholder", !select.value);
            menu.querySelectorAll(".uiki-select-option").forEach((item, index) => {
                item.setAttribute("aria-selected", select.options[index].value === select.value ? "true" : "false");
            });
        }
        function close() {
            menu.classList.add("hidden");
            trigger.setAttribute("aria-expanded", "false");
            trigger.classList.remove("is-open");
        }
        trigger.addEventListener("click", () => {
            const opening = menu.classList.contains("hidden");
            document.querySelectorAll(".uiki-select-menu").forEach((node) => node.classList.add("hidden"));
            document.querySelectorAll(".uiki-select-trigger").forEach((node) => {
                node.setAttribute("aria-expanded", "false");
                node.classList.remove("is-open");
            });
            if (opening) {
                menu.classList.remove("hidden");
                trigger.setAttribute("aria-expanded", "true");
                trigger.classList.add("is-open");
            }
        });
        select.addEventListener("change", sync);
        document.addEventListener("click", (event) => {
            if (!wrap.contains(event.target)) close();
        });
        sync();
    });
}

function initializeWebsite() {
    initializeUniversalSearch();
    initializeUploadSelects();
    initializeNavigation();
    initializeAI();
    initializeSupportBoard();
    initializeAuthentication();
    initializeGameControls();

    // Warm the public game library while the visitor is still on the home screen.
    loadGames();

    const year = $("#currentYear");
    if (year) year.textContent = new Date().getFullYear();

    document.documentElement.dataset.app = "ready";
    console.log("UIKIMODDER initialized successfully.");
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeWebsite, { once: true });
} else {
    initializeWebsite();
}
