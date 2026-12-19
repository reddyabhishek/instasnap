package com.instasnap.film

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Test

class RecordingTest {
    @Test fun checksummingPreservesOriginal() {
        val original = File.createTempFile("recording", ".tmp")
        try {
            original.writeText("abc")
            assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", original.digest())
            assertEquals("abc", original.readText())
        } finally {
            original.delete()
        }
    }
}
