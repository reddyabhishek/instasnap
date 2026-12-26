package com.instasnap.film

import android.app.*
import android.content.*
import android.graphics.*
import android.net.Uri
import android.os.*
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.*
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue

private const val channel="rehearsal"
private const val statusChannel="receiver"
private const val prefix="shoot/"
private const val ongoing=414
private fun Context.manager()=getSystemService(NotificationManager::class.java)
fun Context.channels(){
    manager().createNotificationChannel(NotificationChannel(channel,"Live notifications",NotificationManager.IMPORTANCE_HIGH))
    manager().createNotificationChannel(NotificationChannel(statusChannel,"Receiving session",NotificationManager.IMPORTANCE_LOW))
}
fun Context.allowed()=manager().areNotificationsEnabled()
fun Context.enabledChannel()=(manager().getNotificationChannel(channel)?.importance?:0)>0
fun Context.clearCards(keep:String=""){
    val nm=manager()
    for(n in nm.activeNotifications){
        val tag=n.tag?:continue
        if(tag.startsWith(prefix)&&!tag.startsWith(keep.ifEmpty{"-"}))nm.cancel(tag,n.id)
    }
}
fun Context.portrait(asset:String):Bitmap?{
    if(!asset.matches(Regex("cast:[0-9]{1,2}")))return null
    return assets.open(asset.substringAfter(":")+".jpg").use{BitmapFactory.decodeStream(it)}
}
private fun key(c:J)=listOf("project","run","epoch","id","device").joinToString("/",prefix){c.s(it)}
private fun Context.intentFor(c:J,verb:String):PendingIntent{
    val i=Intent(this,CardActivity::class.java).setData(Uri.parse("instasnap://card/"+key(c)+"/"+verb))
    for(k in listOf("project","run","epoch","id","device","actor"))i.putExtra(k,c.s(k))
    i.putExtra("verb",verb)
    return PendingIntent.getActivity(this,0,i,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
}
private fun Context.privateCard()=Notification.Builder(this,channel).setSmallIcon(R.drawable.snap)
    .setContentTitle("InstaSnap").setContentText("New notification").build()

fun Context.postCard(c:J,art:Bitmap?,update:String=""){
    val n=Notification.Builder(this,channel).setSmallIcon(R.drawable.snap).setContentTitle(c.s("title"))
        .setContentText(update.ifEmpty{c.s("body")}).setVisibility(Notification.VISIBILITY_PRIVATE)
        .setPublicVersion(privateCard()).setOnlyAlertOnce(true).setAutoCancel(false)
        .setContentIntent(intentFor(c,"open")).setTimeoutAfter(3600000)
    if(art!=null)n.setLargeIcon(art)
    if(art!=null&&c.optBoolean("picture"))n.setStyle(Notification.BigPictureStyle().bigPicture(art).setSummaryText(c.s("body")))
    else n.setStyle(Notification.BigTextStyle().bigText(update.ifEmpty{c.s("body")}))
    if(update=="")for(verb in c.strings("actions")){
        val a=Notification.Action.Builder(null as android.graphics.drawable.Icon?,verb,intentFor(c,verb))
        if(Build.VERSION.SDK_INT>=31)a.setAuthenticationRequired(true)
        n.addAction(a.build())
    }
    manager().notify(key(c),1,n.build())
}

class CardActivity:ComponentActivity(){
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        val c=J()
        for(k in listOf("project","actor","device","run","epoch","id","verb"))c.put(k,intent.getStringExtra(k))
        val link=shared(this)
        lifecycleScope.launch{
            try{
                check(!getSystemService(KeyguardManager::class.java).isDeviceLocked)
                val card=withContext(Dispatchers.IO){
                    synchronized(link){
                        check(c.s("actor")==link.me&&c.s("device")==link.vault.get("device")&&c.s("project")==link.vault.get("project"))
                        link.api("/receiver/action",c)
                    }
                }
                if(c.s("verb")=="open"){
                    manager().cancel(key(c),1)
                    if(card.optBoolean("test"))Toast.makeText(this@CardActivity,"Test received",Toast.LENGTH_LONG).show()
                    else startActivity(Intent(this@CardActivity,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("liveCard",c.toString()))
                }else if(c.s("verb")=="Delete")manager().cancel(key(c),1)
                else if(manager().activeNotifications.any{it.tag==key(c)})postCard(card,portrait(card.s("image")),if(c.s("verb")=="Confirm")"Confirmed" else "Following")
            }catch(e:Exception){
                Toast.makeText(this@CardActivity,"Unlock and check the current session",Toast.LENGTH_SHORT).show()
            }finally{finish()}
        }
    }
}

class Receiving:Service(){
    companion object {var until by androidx.compose.runtime.mutableLongStateOf(0L)}
    private val scope=CoroutineScope(SupervisorJob()+Dispatchers.IO)
    private val lease=uuid()
    private var task:Job?=null
    override fun onBind(intent:Intent?)=null
    private fun indicator(lost:Boolean):Notification{
        val stop=PendingIntent.getService(this,0,Intent(this,Receiving::class.java).setAction("stop"),PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this,statusChannel).setSmallIcon(R.drawable.snap).setOngoing(true).setOnlyAlertOnce(true)
            .setContentTitle(if(lost)"Connection lost" else "Receiving enabled")
            .setContentText("Ends "+android.text.format.DateFormat.getTimeFormat(this).format(java.util.Date(until)))
            .addAction(Notification.Action.Builder(null as android.graphics.drawable.Icon?,"Stop",stop).build()).build()
    }
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
        if(intent?.action=="stop"){stopSelf();return START_NOT_STICKY}
        if(task!=null)return START_NOT_STICKY
        channels()
        until=System.currentTimeMillis()+3600000
        startForeground(ongoing,indicator(false))
        val end=SystemClock.elapsedRealtime()+3600000
        val link=shared(this)
        val user=link.me
        task=scope.launch{
            var lost=false
            val ledger=getSharedPreferences("posted",MODE_PRIVATE)
            while(isActive&&user.isNotBlank()&&user==link.me&&SystemClock.elapsedRealtime()<end){
                try{
                    val body=obj("lease" to lease,"actor" to user,"remaining" to end-SystemClock.elapsedRealtime(),
                        "permission" to allowed(),"channel" to enabledChannel(),"clock" to System.currentTimeMillis())
                    val start=SystemClock.elapsedRealtime()
                    val batch=link.api("/receiver",body)
                    if(lost){lost=false;manager().notify(ongoing,indicator(false))}
                    val run=batch.s("run")
                    clearCards(if(run=="")"" else prefix+batch.s("project")+"/"+run+"/")
                    for(c in batch.list("cards")){
                        val tag=key(c)
                        if(c.s("actor")!=user||c.s("device")!=link.vault.get("device"))continue
                        val record=obj("run" to run,"id" to c.uid,"epoch" to c.s("epoch"),"lease" to lease)
                        val saved=ledger.getString(tag,null)
                        if(saved!=null){
                            link.api("/receiver/receipt",J(saved))
                            continue
                        }
                        record.put("received",System.currentTimeMillis())
                        val image=c.s("image")
                        val art=if(image=="")null else portrait(image)?:runCatching{
                            require(image.matches(Regex("[a-f0-9-]{36}")))
                            val file=link.local(image,if(c.optBoolean("picture"))"poster" else "small")
                            if(!file.exists())link.fetch(c.row("asset"),if(c.optBoolean("picture"))"poster" else "small")
                            BitmapFactory.decodeFile(file.path)?.let{Bitmap.createScaledBitmap(it, minOf(640,it.width),maxOf(1,it.height*minOf(640,it.width)/it.width),true)}
                        }.getOrNull()
                        ensureActive()
                        if(!allowed()||!enabledChannel()||image!=""&&art==null||SystemClock.elapsedRealtime()-start>2500){
                            record.put("failure","Check permission, network and artwork")
                        }else{
                            val grant=link.api("/receiver/claim",record)
                            ensureActive()
                            if(!grant.optBoolean("ok")||user!=link.me||SystemClock.elapsedRealtime()-start>3000)continue
                            record.put("attempt",System.currentTimeMillis()).put("monotonic",SystemClock.elapsedRealtime())
                            check(ledger.edit().putString(tag,J(record.toString()).put("failure","Delivery unknown").toString()).commit())
                            try{
                                postCard(c,art)
                                record.put("posted",System.currentTimeMillis())
                                delay(80)
                                record.put("active",manager().activeNotifications.any{it.tag==tag})
                            }catch(e:Exception){record.put("failure","Android rejected the notification")}
                        }
                        ledger.edit().putString(tag,record.toString()).commit()
                        link.api("/receiver/receipt",record)
                    }
                    if(!allowed()||!enabledChannel())break
                    delay(if(run=="")850 else 260)
                }catch(e:CancellationException){throw e}
                catch(e:Exception){
                    if(e is Failure&&e.status in listOf(401,403,410))break
                    if(!lost){lost=true;manager().notify(ongoing,indicator(true))}
                    delay(1000)
                }
            }
            stopSelf()
        }
        return START_NOT_STICKY
    }
    override fun onDestroy(){
        scope.cancel();until=0;clearCards()
        val link=shared(this)
        Thread{runCatching{link.api("/receiver/stop",obj("lease" to lease))}}.start()
        super.onDestroy()
    }
}
