import { h,field,btn,statusLine,download,section } from "./workspace_ui.js";
import { VAULT_KEY,MAX_ENVELOPE_BYTES,encryptWorkspace,decryptWorkspace,readRemote,writeRemote,deleteRemote } from "./workspace_vault.js";

export function vaultControls(store,{onRestore=()=>{}}={}){
  const status=statusLine(),pass=h("input",{type:"password",autocomplete:"new-password",maxlength:512,placeholder:"Strong passphrase (not stored)"}),
    file=h("input",{type:"file",accept:"application/json,.json",class:"ws-file","aria-label":"Choose encrypted workspace backup"}),
    endpoint=h("input",{type:"url",autocomplete:"off",placeholder:"https://your-approved-sync-server"}),
    token=h("input",{type:"password",autocomplete:"off",maxlength:128,placeholder:"Server access token (not stored)"});
  let remote=null,busy=false;
  const guard=h("fieldset",{class:"ws-fieldset"}),remoteState=h("p",{class:"note"},"Remote sync not connected.");
  const notify=m=>status.textContent=m;
  function changeRemote(){remote=null;remoteState.textContent="Remote settings changed. Check server again.";}
  endpoint.addEventListener("input",changeRemote);token.addEventListener("input",changeRemote);
  const run=async fn=>{if(busy)return;busy=true;guard.disabled=true;notify("Working…");try{await fn();}catch(e){notify(e.message);}finally{busy=false;guard.disabled=false;}};
  const noPlain=()=>{if(store.enabled||store.blocked)throw new Error("Turn off plaintext browser saving (or resolve the unreadable copy) before using encrypted on-device or remote restore.");};
  const snapshot=()=>encryptWorkspace(store.backup(),pass.value);
  async function restore(raw,where){
    noPlain();const parsed=await decryptWorkspace(raw,pass.value);
    if(!guard.isConnected)return;
    if(!window.confirm("Replace current "+store.state.projects.length+" project(s) with "+parsed.projects.length+" decrypted project(s) from "+where+"? Export a backup first if necessary.")){notify("Restore cancelled.");return;}
    store.replace(parsed);pass.value="";token.value="";onRestore("Encrypted workspace restored into tab memory. No decrypted browser copy was written.");
  }
  file.addEventListener("change",()=>run(async()=>{
    const f=file.files?.[0];if(!f){notify("Choose a file.");return;}try{if(f.size>MAX_ENVELOPE_BYTES)throw new Error("Encrypted snapshot too large.");await restore(await f.text(),"encrypted file");}finally{file.value="";}
  }));
  guard.append(h("p",{class:"note"},"Encrypted snapshots use AES-256-GCM with a random salt and nonce and 600,000 PBKDF2-SHA256 iterations. Saving is explicit, not automatic. Use a unique strong passphrase, keep it separately, and never store candidate or restricted client data without approval. Lost passphrases cannot be recovered. A compromised browser or site can read unlocked data."),
    field("Vault passphrase",pass,{cls:"span-4"}),
    h("div",{class:"btn-row"},
      btn("Download encrypted backup",()=>run(async()=>{const raw=await snapshot();download("engineering-workspace.encrypted.json",raw,"application/json;charset=utf-8");store.markBackedUp();notify("Encrypted backup prepared. Keep the passphrase separately.");}),"btn"),
      btn("Save encrypted snapshot on this device",()=>run(async()=>{noPlain();const existing=localStorage.getItem(VAULT_KEY);if(existing&&!window.confirm("Replace this browser's existing encrypted snapshot? Keep a copy first if needed.")){notify("Save cancelled.");return;}const raw=await snapshot();localStorage.setItem(VAULT_KEY,raw);notify("Encrypted snapshot saved. New workspace edits are not automatically saved; click save again when ready.");})),
      btn("Unlock saved encrypted snapshot",()=>run(async()=>{const raw=localStorage.getItem(VAULT_KEY);if(!raw)throw new Error("No encrypted browser snapshot found.");await restore(raw,"this browser");})),
      btn("Download saved encrypted snapshot",()=>run(async()=>{const raw=localStorage.getItem(VAULT_KEY);if(!raw)throw new Error("No encrypted browser snapshot found.");download("saved-engineering-workspace.encrypted.json",raw,"application/json;charset=utf-8");notify("Saved encrypted snapshot prepared.");})),
      btn("Remove saved encrypted snapshot",()=>run(async()=>{if(window.confirm("Remove this browser's encrypted snapshot? Unlocked tab data is not removed.")){localStorage.removeItem(VAULT_KEY);notify("Encrypted browser snapshot removed.");}else notify("Removal cancelled.");}))),
    field("Restore encrypted backup (replaces current workspace after confirmation)",file),
    h("h3",{},"Optional cross-device sync"),
    h("p",{class:"note"},"Requires a separately deployed, employer-approved HTTPS vault server. Only encrypted snapshots are sent; the access token authenticates requests and the passphrase is never sent. No server is preconfigured. Push and restore are explicit, not background sync."),
    h("div",{class:"fields"},field("Approved sync server origin",endpoint,{cls:"span-2"}),field("Sync access token",token,{cls:"span-2"})),remoteState,
    h("div",{class:"btn-row"},btn("Check remote snapshot",()=>run(async()=>{
      noPlain();remote=await readRemote(endpoint.value,token.value);remoteState.textContent="Remote revision "+remote.revision+(remote.envelope?" · encrypted snapshot available":" · empty vault");notify("Remote version checked. No data was changed.");
    })),
    btn("Restore remote snapshot",()=>run(async()=>{
      noPlain();if(!remote?.envelope)throw new Error("Check an existing remote snapshot first.");await restore(remote.envelope,"remote revision "+remote.revision);
    })),
    btn("Push encrypted workspace to remote",()=>run(async()=>{
      noPlain();if(!remote)throw new Error("Check remote snapshot first.");if(!window.confirm("Push an encrypted snapshot of the current workspace to the approved server, replacing remote revision "+remote.revision+" if it is unchanged? Export the old remote snapshot first if needed.")){notify("Push cancelled.");return;}
      const rev=remote.revision,raw=await snapshot();
      try{const r=await writeRemote(endpoint.value,token.value,rev,raw);remote={revision:r.revision,envelope:raw};remoteState.textContent="Remote revision "+r.revision+" · encrypted snapshot";notify("Encrypted workspace pushed. Other devices can restore this revision.");}
      catch(e){remote=null;remoteState.textContent="Remote version must be checked again.";throw e;}
    })),
    btn("Download remote encrypted snapshot",()=>run(async()=>{if(!remote?.envelope)throw new Error("Check a remote snapshot first.");download("remote-engineering-workspace.encrypted.json",remote.envelope,"application/json;charset=utf-8");notify("Remote encrypted copy prepared.");})),
    btn("Delete remote encrypted snapshot",()=>run(async()=>{
      if(!remote?.envelope)throw new Error("Check an existing remote snapshot first.");
      if(!window.confirm("Delete the approved server's encrypted snapshot at revision "+remote.revision+"? Local files and server backups are separate. This cannot restore the deleted snapshot.")){notify("Remote deletion cancelled.");return;}
      try{const r=await deleteRemote(endpoint.value,token.value,remote.revision);remote={revision:r.revision,envelope:null};remoteState.textContent="Remote revision "+r.revision+" · empty vault";notify("Remote active snapshot removed. Existing backup copies may still exist.");}
      catch(e){remote=null;remoteState.textContent="Remote version must be checked again.";throw e;}
    }))));
  return h("details",{class:"ws-storage-controls ws-secure-controls"},h("summary",{},"Encrypted backup and optional cross-device sync"),guard,status);
}
