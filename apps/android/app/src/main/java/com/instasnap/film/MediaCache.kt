package com.instasnap.film

import androidx.compose.runtime.*
import java.io.File
import java.io.IOException
import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel

private const val reserve=2147483648L
private const val quota=4294967296L
private val managed=Regex("[0-9a-f-]{36}-(play|small|poster)")
class MediaRequests{
    private val queue=Channel<Pair<String,String>>(512)
    private val queued=mutableSetOf<Pair<String,String>>()
    fun need(id:String,type:String){
        val key=id to type
        if(queued.add(key)&&queue.trySend(key).isFailure)queued.remove(key)
    }
    suspend fun next()=queue.receive().also{queued.remove(it)}
}

@Composable fun MediaCache(m:Model){
    val manifest=m.run.row("manifest")
    val digest=manifest.s("digest")
    val assets=m.data.list("assets")
    val version=remember(m.data){assets.map{it.uid}.sorted().hashCode()}
    LaunchedEffect(m.me,m.epoch,digest,version,m.online){
        if(m.me.isEmpty()||!m.online)return@LaunchedEffect
        val catalog=assets.associateBy{it.uid}
        val dir=m.link.dir
        val files=manifest.list("files")
        val pins=files.map{it.uid+"-"+it.s("name")}.toSet()
        val owner=m.me
        suspend fun load(id:String,type:String,sha:String=""){
            val asset=catalog[id]?:throw IOException("Missing asset "+id)
            val v=asset.row("versions").row(type)
            if(sha.isNotEmpty()&&v.s("sha")!=sha)throw IOException("Wrong version "+id)
            withContext(Dispatchers.IO){
                if(m.link.me!=owner)throw CancellationException()
                val dest=File(dir,"$id-$type")
                if(!dest.exists()){
                    val size=v.optLong("size")
                    val evictable=dir.listFiles().orEmpty().filter{managed.matches(it.name)&&it.name !in pins}
                    var used=evictable.sumOf{it.length()}+if(dest.name in pins)0 else size
                    for(old in evictable.sortedBy{it.lastModified()}){
                        if(used<=quota&&dir.usableSpace>=reserve+size)break
                        val n=old.length()
                        if(old.delete())used-=n
                    }
                    if(dir.usableSpace<reserve+size)throw IOException("Free space needed for "+id)
                }
                m.link.fetch(asset,type,dir).setLastModified(System.currentTimeMillis())
            }
            m.cache++
        }
        if(digest.isNotEmpty()&&m.verified!=digest){
            m.cached=false
            while(isActive){
                try{
                    m.cacheError=""
                    for(f in files)load(f.uid,f.s("name"),f.s("sha"))
                    m.verified=digest;m.cached=true
                    break
                }catch(e:CancellationException){throw e}
                catch(e:Exception){m.cacheError=e.message?:"Media unavailable";delay(3000)}
            }
        }else if(digest.isEmpty())m.cached=true
        while(isActive){
            val (id,type)=m.requests.next()
            if(id !in catalog)continue
            try{load(id,type)}
            catch(e:CancellationException){throw e}
            catch(e:Exception){delay(1500);m.requests.need(id,type)}
        }
    }
}
@Composable fun Prefetch(m:Model,items:List<J>,index:Int,loop:Boolean){
    if(items.isEmpty())return
    LaunchedEffect(m.epoch,items.getOrNull(index%items.size)?.uid,m.online){
        for(i in 0..2){
            val n=index+i
            if(n>=items.size&&!loop)break
            for(id in items[n%items.size].strings("assets"))m.file(id)
        }
    }
}
