package com.instasnap.film

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.work.*
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.*
import java.security.KeyStore
import java.security.MessageDigest
import java.util.UUID
import javax.crypto.*
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.*

typealias J = JSONObject
fun obj(vararg fields: Pair<String,Any?>) = J().apply { fields.forEach { put(it.first,it.second) } }
fun J.s(k:String) = optString(k,"").takeUnless { it=="null" }.orEmpty()
fun J.list(k:String):List<J> = optJSONArray(k)?.let { a -> List(a.length()){ a.getJSONObject(it) } }.orEmpty()
fun J.strings(k:String) = optJSONArray(k)?.let { a -> List(a.length()){a.getString(it)} }.orEmpty()
fun J.row(k:String) = optJSONObject(k) ?: J()
val J.uid:String get() = s("id")
fun uuid() = UUID.randomUUID().toString()
private fun ByteArray.hex()=joinToString(""){"%02x".format(it)}
fun File.digest():String {
    val hash=MessageDigest.getInstance("SHA-256")
    inputStream().use { input ->
        val buf=ByteArray(65536)
        while(true){val n=input.read(buf);if(n<0)break;hash.update(buf,0,n)}
    }
    return hash.digest().hex()
}
class Vault(context:Context){
    private val file=context.getSharedPreferences("sessions",Context.MODE_PRIVATE)
    private val key:SecretKey by lazy {
        val ks=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
        ks.getKey("film",null) as? SecretKey ?: KeyGenerator.getInstance("AES","AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder("film",KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build())
            generateKey()
        }
    }
    fun put(name:String,text:String){
        val cipher=Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE,key)
        file.edit().putString(name,Base64.encodeToString(cipher.iv+cipher.doFinal(text.toByteArray()),Base64.NO_WRAP)).commit()
    }
    fun get(name:String):String{
        val data=file.getString(name,null)?:return ""
        val bytes=Base64.decode(data,Base64.NO_WRAP)
        return Cipher.getInstance("AES/GCM/NoPadding").run {
            init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,bytes,0,12))
            String(doFinal(bytes,12,bytes.size-12))
        }
    }
    fun drop(name:String){file.edit().remove(name).commit()}
}
class Failure(val status:Int,message:String):Exception(message)
class Link(val ctx:Context){
    val vault=Vault(ctx)
    val http=OkHttpClient.Builder().followRedirects(false).build()
    var host=vault.get("host")
    val me get()=vault.get("id")
    val dir get()=File(ctx.filesDir,"projects/"+vault.get("project")+"/"+me).apply{mkdirs()}
    fun local(id:String,type:String="play")=File(dir,"$id-$type")
    @Synchronized fun api(route:String,body:J?=null,key:String=uuid(),bytes:ByteArray?=null,retry:Boolean=true):J{
        require(host.startsWith("https://")&&host.toHttpUrlOrNullSafe()){"Enter an HTTPS server"}
        val builder=Request.Builder().url(host+"/api/v1"+route).header("X-InstaSnap","1").header("Idempotency-Key",key)
        if(route !in listOf("/pair","/login","/refresh","/enrol"))builder.header("Authorization","Bearer "+vault.get("access"))
        if(bytes!=null){
            builder.header("X-Checksum",MessageDigest.getInstance("SHA-256").digest(bytes).hex())
                .header("X-Epoch",body!!.s("epoch")).put(bytes.toRequestBody("application/octet-stream".toMediaType()))
        }else if(body!=null)builder.post(body.toString().toRequestBody("application/json".toMediaType()))
        http.newCall(builder.build()).execute().use { r->
            if(r.code==401&&retry&&route !in listOf("/login","/refresh","/pair","/enrol")){
                try{credentials(api("/refresh",obj("refresh" to vault.get("refresh"),"key" to vault.get("key")),retry=false))}
                catch(e:Failure){
                    if(e.status==410){
                        ctx.clearCards()
                        // Retain unsent camera originals and jobs for crew recovery.
                        dir.listFiles()?.filter{it.name=="snapshot"||it.name.matches(Regex("[a-f0-9-]{36}-(poster|play|small|source|fallback)"))}?.forEach{it.delete()}
                        for(k in listOf("access","refresh","key","id","users","name","run","recent","device","project","pin"))vault.drop(k)
                    }
                    throw e
                }
                return api(route,body,key,bytes,false)
            }
            val data=runCatching{J(r.body!!.string())}.getOrDefault(J())
            if(!r.isSuccessful)throw Failure(r.code,data.s("message").ifBlank{"Please try again"})
            return data
        }
    }
    private fun String.toHttpUrlOrNullSafe()=runCatching{java.net.URI(this).let{it.host!=null&&it.rawUserInfo==null&&it.path.isEmpty()&&it.query==null&&it.fragment==null}}.getOrDefault(false)
    fun credentials(result:J){
        for(k in listOf("access","refresh","device","project","id"))vault.put(k,result.s(k))
    }
    fun enroll(url:String,pin:String){
        require(pin.matches(Regex("[0-9]{6}"))){"Enter the six-digit PIN"}
        val installation=vault.get("installation").ifEmpty{uuid().also{vault.put("installation",it)}}
        host=url.trim().trimEnd('/')
        val r=api("/enrol",obj("pin" to pin,"installation" to installation))
        vault.put("key",r.s("key"));vault.put("host",host);vault.put("name",r.s("login"))
        credentials(r)
    }
    fun pair(url:String,code:String,pin:String){
        require(pin.length>=4){"Choose at least four digits"}
        host=url.trim().trimEnd('/')
        val result=api("/pair",obj("code" to code.trim()))
        require(result.s("origin")==host){"Check server address"}
        vault.put("host",host);vault.put("project",result.s("project"));vault.put("key",result.s("key"));vault.put("pin",pin)
    }
    fun login(name:String,password:String){
        val result=api("/login",obj("login" to name,"password" to password,"key" to vault.get("key")))
        credentials(result)
        val users=J(vault.get("users").ifBlank{"{}"})
        users.put(name,password);vault.put("users",users.toString());vault.put("name",name)
    }
    fun signOut(){
        api("/logout",J())
        val users=J(vault.get("users").ifBlank{"{}"});users.remove(vault.get("name"));vault.put("users",users.toString())
        File(dir,"snapshot").delete()
        for(k in listOf("access","refresh","id","name","run","recent"))vault.drop(k)
    }
    fun fetch(asset:J,type:String,folder:File=dir):File{
        val uid=asset.uid
        val file=File(folder,"$uid-$type")
        val sha=asset.row("versions").row(type).s("sha")
        if(file.exists()&&file.digest()==sha)return file
        val temp=File(file.path+".part")
        val req=Request.Builder().url("$host/api/v1/media/$uid/$type").header("Authorization","Bearer "+vault.get("access")).build()
        http.newCall(req).execute().use {
            if(!it.isSuccessful)throw IOException("Media unavailable")
            it.body!!.byteStream().use{input->temp.outputStream().use{out->input.copyTo(out)}}
        }
        if(temp.digest()!=sha||!temp.renameTo(file)){temp.delete();throw IOException("Checksum failed for "+uid+" / "+type)}
        return file
    }
    fun enqueue(body:J,files:List<File> = emptyList(),options:J=J(),keyOverride:String=uuid()){
        val key=keyOverride
        body.put("project",vault.get("project"))
        if(vault.get("run").isNotBlank())body.put("take",vault.get("run"))
        val task=obj("key" to key,"owner" to me,"project" to vault.get("project"),"body" to body,
            "files" to JSONArray(files.map{it.absolutePath}),"options" to options)
        val temp=File(dir,"$key.pending");temp.writeText(task.toString())
        val out=File(dir,"$key.job");check(temp.renameTo(out))
        schedule(out)
    }
    fun schedule(job:File){
        val req=OneTimeWorkRequestBuilder<Transfer>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setInputData(workDataOf("file" to job.absolutePath)).build()
        WorkManager.getInstance(ctx).enqueueUniqueWork(job.name,ExistingWorkPolicy.KEEP,req)
    }
}
class Transfer(ctx:Context,params:WorkerParameters):CoroutineWorker(ctx,params){
    override suspend fun doWork():Result=withContext(Dispatchers.IO){
        val job=File(inputData.getString("file")!!)
        if(!job.exists())return@withContext Result.success()
        val task=J(job.readText())
        val link=shared(applicationContext)
        val body=task.row("body")
        val key=task.s("key")
        fun current()=task.s("owner")==link.me&&task.s("project")==link.vault.get("project")
        if(!current())return@withContext Result.retry()
        try{
            val authority=link.api("/sync")
            if(authority.optInt("epoch")!=body.optInt("epoch")||authority.row("run").uid!=body.s("take")||
                authority.row("run").s("phase") in listOf("Cancelled","Stopped","Failed","Completed"))throw Failure(409,"Take ended")
            if(authority.row("run").s("phase")=="Paused")return@withContext Result.retry()
            val ids=JSONArray()
            for((n,path) in task.strings("files").withIndex()){
                val f=File(path)
                val epoch=obj("epoch" to body.getInt("epoch"))
                val start=link.api("/actions",obj("op" to "upload","epoch" to body.getInt("epoch"),"size" to f.length(),
                    "video" to f.extension.equals("mp4",true),"sha" to f.digest(),"options" to task.row("options")),"$key-$n-create")
                val uid=start.uid
                val status=link.api("/uploads/$uid")
                if(status.s("status")=="failed")throw Failure(422,status.s("error"))
                if(status.s("status")=="uploading"){
                    val done=status.strings("parts")
                    f.inputStream().use{input->
                        val buffer=ByteArray(8388608)
                        var part=0
                        while(true){
                            var total=0
                            while(total<buffer.size){val count=input.read(buffer,total,buffer.size-total);if(count<0)break;total+=count}
                            if(total==0)break
                            if(!current())return@withContext Result.retry()
                            if(part.toString() !in done)link.api("/uploads/$uid/$part",epoch,"$key-$n-$part",buffer.copyOf(total))
                            part++
                        }
                    }
                    link.api("/actions",epoch.put("op","complete").put("id",uid),"$key-$n-complete")
                }
                var state=link.api("/uploads/$uid")
                for(i in 1..45){
                    if(state.s("status") in listOf("ready","failed"))break
                    delay(1500);state=link.api("/uploads/$uid")
                }
                if(state.s("status")=="failed")throw Failure(422,state.s("error"))
                if(state.s("status")!="ready")return@withContext Result.retry()
                ids.put(uid)
            }
            if(ids.length()>0)when(body.s("op")){
                "message"->body.put("asset",ids.getString(0))
                "profile"->body.put("avatar",ids.getString(0))
                else->body.put("assets",ids)
            }
            synchronized(link){
                if(!current())throw IOException("Account changed")
                link.api("/actions",body,key)
            }
            job.delete()
            Result.success()
        }catch(e:Failure){
            if(e.status>=500||e.status==429||e.status==401)Result.retry()
            else{job.renameTo(File(job.path+".review"));Result.failure()}
        }catch(e:IOException){Result.retry()}
    }
}
private var instance:Link?=null
@Synchronized fun shared(ctx:Context):Link=instance?:Link(ctx.applicationContext).also{instance=it}
