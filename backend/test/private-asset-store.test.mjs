import test from "node:test";
import assert from "node:assert/strict";
import { createPrivateAssetStore } from "../storage/private-asset-store.mjs";
const owner = "11111111-1111-4111-8111-111111111111";
const project = "22222222-2222-4222-8222-222222222222";
const asset = "33333333-3333-4333-8333-333333333333";
function setup({ projectExists = true, head = { byteSize: 1024, contentType: "image/png", sha256: "a".repeat(64) }, scan = { clean: true }, scanError = false } = {}) {
 const calls=[];
 const rows=[];
 let assetStatus="pending";
 const client={async query(sql,params=[]){calls.push({sql,params});if(sql.includes("SELECT status FROM studio_assets"))return {rows:[{status:assetStatus}]};if(sql.includes("UPDATE studio_assets SET status = 'quarantined'"))assetStatus="quarantined";if(sql.includes("UPDATE studio_assets SET status = 'available'"))assetStatus="available";if(sql.includes("SELECT head_revision"))return {rows:[{head_revision:0}]};return {rows:[],rowCount:1};},release(){calls.push({sql:"RELEASE"});}};
 const pool={calls,rows,async query(sql,params=[]){calls.push({sql,params});if(sql.includes("SELECT id FROM studio_projects"))return {rows:projectExists?[{id:project}]:[]};if(sql.includes("SELECT id, object_key"))return {rows:rows.length?[rows[0]]:[]};if(sql.includes("SELECT object_key, original_name"))return {rows:rows.length?[rows[0]]:[]};if(sql.includes("UPDATE studio_assets SET status = 'deleting'")){assetStatus="deleting";return {rows:rows.length?[{object_key:rows[0].object_key}]:[]};}if(sql.includes("UPDATE studio_assets SET status = 'deleted'"))assetStatus="deleted";if(sql.includes("INSERT INTO studio_assets"))rows.push({id:asset,object_key:params[3],original_name:params[4],content_type:params[6],byte_size:params[7],sha256:params[8],status:"pending"});return {rows:[],rowCount:1};},async connect(){calls.push({sql:"CONNECT"});return client;}};
 const storage={async signUpload(args){calls.push({storage:"signUpload",args});return {url:"https://private-storage.example/upload"};},async signDownload(args){calls.push({storage:"signDownload",args});return {url:"https://private-storage.example/download"};},async headObject(args){calls.push({storage:"headObject",args});return head;},async deleteObject(args){calls.push({storage:"deleteObject",args});}};
 const scanner={async scanObject(args){calls.push({scanner:"scanObject",args});if(scanError)throw new Error("scanner offline");return scan;}};
 return {pool,storage,scanner,calls,rows,store:createPrivateAssetStore(pool,storage,scanner,{makeId:()=>asset})};
}
test("upload initiation checks ownership, validates metadata and creates a private pending object",async()=>{
 const s=setup();
 const result=await s.store.beginUpload({ownerId:owner,projectId:project,originalName:"my scene.png",mediaType:"image",contentType:"image/png",byteSize:1024,sha256:"a".repeat(64)});
 assert.equal(result.assetId,asset);
 assert.equal(result.expiresInSeconds,300);
 assert.equal(s.rows[0].status,"pending");
 assert.match(s.rows[0].object_key,new RegExp("^private/"+owner+"/"+project+"/"));
 assert.deepEqual(s.calls.find(c=>c.storage==="signUpload").args,{objectKey:s.rows[0].object_key,contentType:"image/png",byteSize:1024,expiresInSeconds:300});
});
test("uploads are rejected for foreign projects, unsafe MIME and oversize files",async()=>{
 const missing=setup({projectExists:false});
 await assert.rejects(missing.store.beginUpload({ownerId:owner,projectId:project,originalName:"x.png",mediaType:"image",contentType:"image/png",byteSize:1}),{status:404});
 const s=setup();
 await assert.rejects(s.store.beginUpload({ownerId:owner,projectId:project,originalName:"x.svg",mediaType:"image",contentType:"image/svg+xml",byteSize:1}),{status:415});
 await assert.rejects(s.store.beginUpload({ownerId:owner,projectId:project,originalName:"x.mp4",mediaType:"video",contentType:"video/mp4",byteSize:251*1024*1024}),{status:413});
});
test("completion verifies stored bytes and MIME before making asset available",async()=>{
 const s=setup();
 await s.store.beginUpload({ownerId:owner,projectId:project,originalName:"x.png",mediaType:"image",contentType:"image/png",byteSize:1024,sha256:"a".repeat(64)});
 const result=await s.store.completeUpload({ownerId:owner,projectId:project,assetId:asset});
 assert.equal(result.status,"available");
 assert.ok(s.calls.some(c=>c.sql?.includes("UPDATE studio_assets SET status = 'available'")));
 assert.ok(s.calls.some(c=>c.sql?.includes("status = 'quarantined'")));
 assert.ok(s.calls.some(c=>c.scanner==="scanObject"));
 assert.ok(s.calls.some(c=>c.sql?.includes("INSERT INTO studio_sync_events")));
});
test("mismatched upload remains pending and cannot be downloaded",async()=>{
 const s=setup({head:{byteSize:9,contentType:"image/jpeg",sha256:"b".repeat(64)}});
 await s.store.beginUpload({ownerId:owner,projectId:project,originalName:"x.png",mediaType:"image",contentType:"image/png",byteSize:1024});
 await assert.rejects(s.store.completeUpload({ownerId:owner,projectId:project,assetId:asset}),{status:422});
 assert.equal(s.calls.some(c=>c.sql?.includes("status = 'available'")),false);
});
test("download URLs are short-lived and only issued for available owner-scoped assets",async()=>{
 const s=setup();
 s.rows.push({id:asset,object_key:"private/"+owner+"/"+project+"/"+asset,original_name:"x.png",content_type:"image/png",status:"available"});
 const result=await s.store.createDownloadUrl({ownerId:owner,projectId:project,assetId:asset});
 assert.equal(result.expiresInSeconds,120);
 assert.equal(result.downloadUrl,"https://private-storage.example/download");
 const call=s.calls.find(c=>c.storage==="signDownload");
 assert.equal(call.args.expiresInSeconds,120);
 assert.match(s.calls.find(c=>c.sql?.includes("SELECT object_key, original_name")).sql,/owner_id = \$3 AND status = 'available'/);
});
test("deletion removes private object before marking metadata deleted",async()=>{
 const s=setup();
 s.rows.push({id:asset,object_key:"private/"+owner+"/"+project+"/"+asset,status:"available"});
 await s.store.deleteAsset({ownerId:owner,projectId:project,assetId:asset});
 assert.ok(s.calls.findIndex(c=>c.storage==="deleteObject")<s.calls.findIndex(c=>c.sql?.includes("status = 'deleted'")));
 assert.ok(s.calls.some(c=>c.sql?.includes("INSERT INTO studio_sync_events") && c.sql.includes("asset_removed")));
});

test("unsafe scan verdict leaves the asset quarantined and unavailable",async()=>{
 const s=setup({scan:{clean:false}});
 await s.store.beginUpload({ownerId:owner,projectId:project,originalName:"x.png",mediaType:"image",contentType:"image/png",byteSize:1024});
 await assert.rejects(s.store.completeUpload({ownerId:owner,projectId:project,assetId:asset}),{status:422});
 assert.ok(s.calls.some(c=>c.sql?.includes("status = 'quarantined'")));
 assert.equal(s.calls.some(c=>c.sql?.includes("status = 'available'")),false);
});

test("scanner outage leaves the asset quarantined for safe retry",async()=>{
 const s=setup({scanError:true});
 await s.store.beginUpload({ownerId:owner,projectId:project,originalName:"x.png",mediaType:"image",contentType:"image/png",byteSize:1024});
 await assert.rejects(s.store.completeUpload({ownerId:owner,projectId:project,assetId:asset}),{status:503});
 assert.ok(s.calls.some(c=>c.sql?.includes("status = 'quarantined'")));
 assert.equal(s.calls.some(c=>c.sql?.includes("status = 'available'")),false);
});
