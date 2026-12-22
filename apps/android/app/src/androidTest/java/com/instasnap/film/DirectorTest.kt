package com.instasnap.film

import android.graphics.Bitmap
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.sp
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.json.JSONArray
import org.junit.Rule
import org.junit.Test

class DirectorTest {
    @get:Rule val compose=createAndroidComposeRule<MainActivity>()
    @Test fun neutralJourney(){
        val width=InstrumentationRegistry.getArguments().getString("captureWidth")
        val ui=InstrumentationRegistry.getInstrumentation().uiAutomation
        val activity=compose.activity
        val at=1700000000000L
        val people=(0..59).map{i->obj("id" to "crowd:$i","name" to "Nila","username" to (listOf("sky","river","paper","garden","colour","forest")[i%6]+".day"+i),"avatar" to "art:$i","bio" to "Light and colour ✨")}
        val post=obj("id" to "p","kind" to "Post","assets" to JSONArray(listOf("neutral")),"at" to at,"author" to "me","caption" to "ଓଡ଼ିଆ परीक्षण 📷","metrics" to obj("comments" to obj("display" to "15K"),"likes" to obj("display" to "480K"),"views" to obj("display" to "2.1M")))
        val feeds=listOf("Home","Following","Search","Reels","Stories").map{k->obj("id" to k,"name" to k,"entries" to JSONArray(listOf(obj("post" to "p"))))}
        val alerts=listOf("follow","request","mutual","suggested","like","accepted").mapIndexed{i,k->
            obj("id" to "a$i","author" to people[i].uid,"type" to k,"at" to at,"to" to "me","cue" to "a$i","post" to "p","screen" to "Profile","destination" to people[i].uid,"text" to listOf("started following you","requested to follow you","followed you back","Suggested for you","liked your post","accepted your follow request")[i])
        }
        val comments=people.mapIndexed{i,p->obj("id" to "comment:$i","author" to p.uid,"ref" to "p","text" to listOf("Beautiful colours ✨","What a view","ଓଡ଼ିଆ परीक्षण","That light!","Such a nice day","Amazing detail")[i%6],"at" to at,"likes" to i,"position" to i)}
        comments[1].put("parent",comments.first().uid)
        val threads=people.take(24).mapIndexed{i,p->
            val text=listOf("Good morning","How are you?","Hello 👋","See you soon","That light!","Beautiful colours")[i%6]
            obj("id" to p.uid,"tab" to if(i==1)"Requests" else "Primary","at" to at-i*67000,"snippet" to text,"unread" to if(i<2)0 else 1,"online" to (i%2==0),
                "messages" to JSONArray(listOf(obj("at" to at-67000,"text" to "Hey!","out" to true),obj("at" to at,"text" to text))))
        }
        val world=obj("id" to "world","people" to JSONArray(people),"comments" to JSONArray(comments),"threads" to JSONArray(threads),
            "lists" to obj("me/followers" to JSONArray(people.map{it.uid}),"me/suggested" to JSONArray(people.take(4).map{it.uid})))
        val model=Model(activity,kotlinx.coroutines.MainScope())
        model.me="me"
        model.data=obj("id" to "me","epoch" to 1,"world" to world,"at" to at,"run" to obj("id" to "take","phase" to "Prepared","date" to at,"freeze" to true,"prepared" to "neutral"),
            "view" to obj("threads" to JSONArray(threads),"alerts" to JSONArray(alerts),"relationships" to obj("crowd:0" to obj("follows" to true),"crowd:2" to obj("following" to true),"crowd:5" to obj("following" to true)),
                "badges" to obj("main" to obj("display" to "99+"),"requests" to obj("display" to "120"),"activity" to obj("display" to "6"))),
            "state" to obj("profiles" to JSONArray(listOf(obj("id" to "me","username" to "fixture.one","name" to "Nila","avatar" to "art:18","metrics" to obj("followers" to obj("display" to "1.2M"))))),
            "feeds" to JSONArray(feeds),"posts" to JSONArray(listOf(post))))
        val bars=Bitmap.createBitmap(540,660,Bitmap.Config.ARGB_8888)
        val canvas=android.graphics.Canvas(bars)
        val paint=android.graphics.Paint()
        listOf(0xff223d59,0xff357c91,0xff6bb8bb,0xffe8c872,0xffe69179,0xffb15877).forEachIndexed{i,c->
            paint.color=c.toInt();canvas.drawRect(i*90f,0f,(i+1)*90f,660f,paint)
        }
        for(kind in listOf("poster","play"))model.link.local("neutral",kind).outputStream().use{bars.compress(Bitmap.CompressFormat.PNG,100,it)}
        compose.runOnUiThread{
            activity.setContent{
                MaterialTheme(typography=Typography(bodyLarge=androidx.compose.ui.text.TextStyle(fontSize=14.sp,lineHeight=20.sp))){
                    Surface(Modifier.fillMaxSize().safeDrawingPadding()){Actor(model);if(model.sheet!="")Panels(model)}
                }
            }
        }
        fun shot(name:String){
            if(width==null)return
            compose.waitForIdle()
            Thread.sleep(if(name=="camera")1400 else 380)
            val img=ui.takeScreenshot()
            File(activity.filesDir,"$name-$width.png").outputStream().use{img.compress(Bitmap.CompressFormat.PNG,100,it)}
            img.recycle()
        }
        fun open(route:String,ref:String="",sheet:String=""){
            compose.runOnIdle{model.go(route,ref);if(sheet!="")model.panel(sheet,ref)}
        }
        compose.onNodeWithText("99+").assertExists()
        shot("home")
        compose.onNodeWithText("Following").performClick()
        shot("following")
        open("Post","p","Comments")
        compose.onNodeWithText("View replies (1)").performClick()
        compose.onNodeWithText("What a view").assertExists()
        shot("comments")
        compose.onAllNodes(hasScrollToIndexAction()).onLast().performScrollToIndex(45)
        compose.onNodeWithText("garden.day45",substring=true).assertExists()
        shot("scroll")
        open("Profile","crowd:0")
        compose.onNodeWithText("Follow back").assertExists()
        shot("shell")
        open("Activity")
        compose.onNodeWithText("Confirm").assertExists()
        shot("activity")
        open("Messages")
        compose.onNodeWithText("Requests 120").assertExists()
        shot("inbox")
        if(width==null)return
        open("Requests");shot("requests")
        open("Thread","crowd:1");shot("request-thread")
        open("Thread","crowd:0");shot("chat")
        open("Profile","me");shot("profile")
        open("Profile","me","followers");shot("followers")
        open("Search");shot("search")
        open("Reels");shot("reel")
        open("Story","p");shot("story")
        open("Wall");shot("wall")
        open("Review");shot("review")
        open("Camera");shot("camera")
    }
}
