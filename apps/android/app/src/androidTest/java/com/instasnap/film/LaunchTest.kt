package com.instasnap.film

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class LaunchTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()
    @Test fun cleanInstallRequiresPairing() {
        compose.onNodeWithText("InstaSnap").assertIsDisplayed()
        compose.onNodeWithText("Pair phone").assertIsDisplayed()
        compose.onNodeWithText("Six-digit device PIN").assertIsDisplayed()
        compose.onNodeWithText("Advanced setup").performClick()
        compose.onNodeWithText("Pairing code").assertExists()
        compose.onNodeWithText("New crew PIN").assertExists()
    }
}
