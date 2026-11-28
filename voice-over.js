(()=>{const $=id=>document.getElementById(id);let recorder=null,stream=null,chunks=[],recordUrl=null,timer=null,started=0,importedUrls=[];const synth=window.speechSynthesis;let voices=[];
function setRecordState(text){$("recordState").textContent=text}
function clock(){const s=Math.floor((Date.now()-started)/1000);$("recordClock").textContent=String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")}
async function startRecording(){if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){$("recordStatus").textContent="This browser does not support microphone recording. Try a current version of Chrome or Edge.";return}try{stream=await navigator.mediaDevices.getUserMedia({audio:true});chunks=[];recorder=new MediaRecorder(stream);recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=()=>{const blob=new Blob(chunks,{type:recorder.mimeType||"audio/webm"});if(recordUrl)URL.revokeObjectURL(recordUrl);recordUrl=URL.createObjectURL(blob);$("recordedAudio").src=recordUrl;$("downloadRecording").href=recordUrl;$("recordResult").hidden=false;stream?.getTracks().forEach(t=>t.stop());stream=null;$("recordStatus").textContent="Recording ready. Preview it or download the audio file.";};recorder.start();started=Date.now();$("recordDisplay")?.classList.add("recording");document.querySelector(".record-display").classList.add("recording");setRecordState("RECORDING");$("recordLight").classList.add("recording");$("startRecording").disabled=true;$("stopRecording").disabled=false;timer=setInterval(clock,250);$("recordStatus").textContent="Recording in progress. Select Stop when your take is complete."}catch(e){$("recordStatus").textContent=e.name==="NotAllowedError"?"Microphone permission was denied. Allow microphone access in your browser and try again.":"Could not start the microphone: "+e.message}}
function stopRecording(){if(recorder&&recorder.state!=="inactive")recorder.stop();clearInterval(timer);$("recordLight").classList.remove("recording");document.querySelector(".record-display").classList.remove("recording");setRecordState("TAKE COMPLETE");$("startRecording").disabled=false;$("stopRecording").disabled=true}
function loadVoices(){if(!synth){$("voiceSelect").innerHTML="<option>Speech synthesis is not supported here</option>";$("previewVoice").disabled=true;return}voices=synth.getVoices();const select=$("voiceSelect"),previous=select.value;select.innerHTML="";if(!voices.length){select.innerHTML="<option value=\"\">Browser voices are loading…</option>";return}voices.forEach((v,i)=>{const o=document.createElement("option");o.value=String(i);o.textContent=v.name+" ("+v.lang+")"+(v.default?" · default":"");select.append(o)});if(previous&&voices[Number(previous)])select.value=previous}
function speak(){const text=$("voiceScript").value.trim();if(!text){$("speechStatus").textContent="Add a script before previewing the voice.";return}if(!synth){$("speechStatus").textContent="Speech synthesis is not supported in this browser.";return}synth.cancel();const u=new SpeechSynthesisUtterance(text);const v=voices[Number($("voiceSelect").value)];if(v)u.voice=v;let rate=Number($("voiceRate").value),pitch=Number($("voicePitch").value);const mood=$("voiceMood").value;if(mood==="dramatic"){rate*=.86;pitch*=.92}else if(mood==="whisper"){rate*=.9;pitch*=.82}else if(mood==="energetic"){rate*=1.15;pitch*=1.12}else if(mood==="calm"){rate*=.9;pitch*=.96}else if(mood==="ominous"){rate*=.78;pitch*=.72}u.rate=Math.max(.1,Math.min(10,rate));u.pitch=Math.max(0,Math.min(2,pitch));u.onstart=()=>{$("stopVoice").disabled=false;$("speechStatus").textContent="Preview playing. This is browser/device speech synthesis, not an exported AI voice file."};u.onend=()=>{$("stopVoice").disabled=true;$("speechStatus").textContent="Voice preview complete."};u.onerror=e=>{$("stopVoice").disabled=true;$("speechStatus").textContent="Voice preview error: "+e.error};synth.speak(u)}
$("startRecording").addEventListener("click",startRecording);$("stopRecording").addEventListener("click",stopRecording);$("previewVoice").addEventListener("click",speak);$("stopVoice").addEventListener("click",()=>{synth?.cancel();$("stopVoice").disabled=true;$("speechStatus").textContent="Voice preview stopped."});$("voiceRate").addEventListener("input",e=>$("rateValue").textContent=Number(e.target.value).toFixed(2)+"×");$("voicePitch").addEventListener("input",e=>$("pitchValue").textContent=Number(e.target.value).toFixed(2));if(synth){loadVoices();synth.onvoiceschanged=loadVoices}
$("audioImport").addEventListener("change",e=>{const files=[...e.target.files];const host=$("audioLibrary");if(host.querySelector(".audio-empty"))host.innerHTML="";files.forEach(file=>{const url=URL.createObjectURL(file);importedUrls.push(url);const card=document.createElement("div");card.className="audio-item";const name=document.createElement("b");name.textContent=file.name;const meta=document.createElement("small");meta.textContent=(file.size/1024/1024).toFixed(2)+" MB · "+file.type;const audio=document.createElement("audio");audio.controls=true;audio.src=url;card.append(name,meta,audio);host.append(card)});e.target.value=""});
function getCharacters(){try{return JSON.parse(localStorage.getItem("infinity-voice-identities-v1")||"[]")}catch{return []}}function saveCharacters(items){localStorage.setItem("infinity-voice-identities-v1",JSON.stringify(items))}
function renderCharacters(){const host=$("characterLibrary"),items=getCharacters();host.innerHTML="";if(!items.length){host.innerHTML='<div class="audio-empty">No character voice identities saved on this device yet.</div>';return}items.forEach((item,index)=>{const card=document.createElement("div");card.className="character-item";const name=document.createElement("b");name.textContent=item.name;const notes=document.createElement("small");notes.textContent="Signature: "+(item.voice||"Rachel")+" · "+(item.delivery||"natural")+" delivery. "+item.notes;const apply=document.createElement("button");apply.className="outline-cta";apply.textContent="Use this character voice";apply.style.marginTop="9px";apply.addEventListener("click",()=>{const aiVoice=$("aiVoice"),aiDelivery=$("aiDelivery");if(aiVoice)aiVoice.value=item.voice||"Rachel";if(aiDelivery)aiDelivery.value=item.delivery||"natural";const script=$("aiScript");if(script)script.focus();const status=$("aiGenerateStatus");if(status)status.textContent=item.name+" voice selected. Add dialogue to generate a performance."});const del=document.createElement("button");del.className="outline-cta";del.textContent="Remove";del.style.margin="9px 0 0 7px";del.addEventListener("click",()=>{const next=getCharacters();next.splice(index,1);saveCharacters(next);renderCharacters()});card.append(name,notes,apply,del);host.append(card)})}
$("saveCharacter").addEventListener("click",()=>{const name=$("characterName").value.trim(),notes=$("characterNotes").value.trim(),voice=$("characterVoice")?.value||"Rachel",delivery=$("characterDelivery")?.value||"natural";if(!name){$("characterName").focus();return}const items=getCharacters();items.push({name,notes:notes||"No voice direction notes added.",voice,delivery});saveCharacters(items);$("characterName").value="";$("characterNotes").value="";renderCharacters()});renderCharacters();
window.addEventListener("beforeunload",()=>{stream?.getTracks().forEach(t=>t.stop());if(recordUrl)URL.revokeObjectURL(recordUrl);importedUrls.forEach(URL.revokeObjectURL);synth?.cancel()});
})();
(()=> {
 const $=id=>document.getElementById(id);
 const SUPABASE_URL="https://ceutalekgoeysdjnwnbp.supabase.co";
 const SUPABASE_KEY="sb_publishable_JXVsHdbzyRQmR7cA6gFICg_xtHBZzX4";
 const OWNER="contact.kaevorynstudios@gmail.com";
 let client=null,session=null,generating=false,audioUrl=null;
 const status=$("aiAuthStatus"),button=$("generateAiVoice");
 function authUI(){
  const user=session?.user||null,owner=String(user?.email||"").toLowerCase()===OWNER;
  status.textContent=!user?"Sign in with the approved studio owner email to unlock private AI generation.":owner?"Signed in as the studio owner. AI voice generation is available.": "Signed in as "+(user.email||"another account")+". This account is not approved for generation.";
  $("aiSignIn").hidden=!!user;$("aiSignOut").hidden=!user;
  $("aiOwnerEmail").hidden=!!user;
  button.disabled=!owner||generating;
  button.textContent=generating?"Generating voice audio…":"✧ Generate AI voice audio";
 }
 function estimate(){const n=$("aiScript").value.length;$("aiCharCount").textContent=n.toLocaleString()+" / 5,000 characters";$("aiEstimate").textContent="Rate estimate: $"+(n*.08/1000).toFixed(4)+" at $0.08 / 1,000 characters. Actual charge may vary."}
 $("aiScript").addEventListener("input",estimate);estimate();
 if(!window.supabase?.createClient){status.textContent="Secure sign-in could not load. Refresh this page and try again.";return}
 client=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
 client.auth.onAuthStateChange((_event,next)=>{session=next;authUI()});
 client.auth.getSession().then(({data,error})=>{if(error){status.textContent="Could not read your secure sign-in session. Refresh the page.";return}session=data.session;authUI()});
 $("aiSignIn").addEventListener("click",async()=>{
  const email=$("aiOwnerEmail").value.trim().toLowerCase();
  if(email!==OWNER){status.textContent="Use the approved studio owner email address.";return}
  $("aiSignIn").disabled=true;status.textContent="Sending a secure sign-in link…";
  const {error}=await client.auth.signInWithOtp({email,options:{emailRedirectTo:window.location.origin+window.location.pathname}});
  $("aiSignIn").disabled=false;status.textContent=error?"Sign-in link could not be sent: "+error.message:"Check the owner inbox for the secure sign-in link, then open it on this device.";
 });
 $("aiSignOut").addEventListener("click",async()=>{await client.auth.signOut();session=null;authUI()});
 button.addEventListener("click",async()=>{
  if(!session?.user||String(session.user.email||"").toLowerCase()!==OWNER){$("aiGenerateStatus").textContent="Sign in with the approved studio owner account first.";return}
  const raw=$("aiScript").value.trim();if(!raw){$("aiGenerateStatus").textContent="Write a script before generating audio.";return}
  const estimated=raw.length*.08/1000;
  const voice=$("aiVoice").value,delivery=$("aiDelivery").value;
  const confirmText="Generate one AI voice-over with "+voice+"?\n\nScript: "+raw.length+" characters\nPublished rate: $0.08 per 1,000 characters\nSimple rate estimate: $"+estimated.toFixed(4)+"\n\nActual billing may vary. This request may incur a charge to the connected Fal account. Continue?";
  if(!window.confirm(confirmText))return;
  generating=true;authUI();$("aiGenerateStatus").textContent="Submitting your voice request securely…";
  try{
   const {data,error}=await client.functions.invoke("generate-voice",{body:{text:raw,voice,delivery,stability:Number($("aiStability").value),language_code:$("aiLanguage").value||null}});
   if(error)throw new Error(error.message||"Secure voice request failed.");
   if(!data?.ok||typeof data.audio?.url!=="string")throw new Error(data?.error||"The voice service did not return an audio file.");
   audioUrl=data.audio.url;$("aiAudio").src=audioUrl;$("aiDownload").href=audioUrl;
   if(data.audio.file_name)$("aiDownload").download=data.audio.file_name;
   $("aiResult").hidden=false;$("aiGenerateStatus").textContent="AI voice generated. Preview it below or download the MP3. Generated audio is hosted by the provider; download it to keep your own copy.";
  }catch(e){$("aiGenerateStatus").textContent="Could not generate voice: "+(e.message||"Unknown error");}
  finally{generating=false;authUI()}
 });
})();
