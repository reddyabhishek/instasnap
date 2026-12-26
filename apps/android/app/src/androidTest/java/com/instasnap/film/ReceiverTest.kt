package com.instasnap.film

import android.app.NotificationManager
import android.content.Intent
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Test

import org.junit.Assert.assertTrue

class ReceiverTest {
    @Test fun isolatedLiveCards(){
        val args=InstrumentationRegistry.getArguments()
        if(args.getString("lab")!="local"||BuildConfig.FLAVOR!="set"){
            val inst=InstrumentationRegistry.getInstrumentation()
            val ctx=inst.targetContext
            ctx.channels()
            if(android.os.Build.VERSION.SDK_INT>=33)inst.uiAutomation.grantRuntimePermission(ctx.packageName,android.Manifest.permission.POST_NOTIFICATIONS)
            val nm=ctx.getSystemService(NotificationManager::class.java)
            val run=uuid()
            val types=listOf("like","follow","comment","message","share","repost")
            try{
                for((i,type) in types.withIndex()){
                    val card=obj("project" to "fixture","run" to run,"epoch" to 1,"id" to uuid(),"device" to "isolated","title" to type,"body" to "Neutral","picture" to (i==0))
                    if(i==1)card.put("actions",org.json.JSONArray().put("Follow back"))
                    val art=checkNotNull(ctx.portrait("cast:"+i))
                    ctx.postCard(card,art)
                    Thread.sleep(450)
                }
                val cards=nm.activeNotifications.filter{it.tag?.startsWith("shoot/fixture/"+run+"/")==true}
                assertTrue(cards.size==6)
                assertTrue(cards.all{it.notification.publicVersion!=null&&it.notification.contentIntent!=null})
                assertTrue(cards.any{it.notification.actions?.firstOrNull()?.title=="Follow back"})
            }finally{
                for(n in nm.activeNotifications)if(n.tag?.startsWith("shoot/fixture/"+run+"/")==true)nm.cancel(n.tag,n.id)
            }
            return
        }
        val inst=InstrumentationRegistry.getInstrumentation()
        val link=shared(inst.targetContext)
        check(link.me.isBlank()&&link.host.isBlank())
        link.enroll("https://localhost:18488",args.getString("code")!!)
        ActivityScenario.launch(MainActivity::class.java).use{scenario->
            scenario.onActivity{it.startForegroundService(Intent(it,Receiving::class.java))}
            val manager=inst.targetContext.getSystemService(NotificationManager::class.java)
            val seen=mutableSetOf<String>()
            val end=System.currentTimeMillis()+360000
            while(System.currentTimeMillis()<end){
                for(n in manager.activeNotifications){
                    val tag=n.tag?:continue
                    if(tag.startsWith("shoot/"))seen.add(tag)
                }
                if(java.io.File(inst.targetContext.filesDir,"finished").exists())break
                Thread.sleep(200)
            }
            assertTrue(seen.size>=6)
        }
    }
}
