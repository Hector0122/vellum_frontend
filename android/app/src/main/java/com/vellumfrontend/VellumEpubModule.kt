package com.vellumfrontend

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.util.zip.ZipFile

/**
 * Minimal zip access so JS can read an imported EPUB's metadata
 * (container.xml, the OPF) and extract its cover image. Parsing lives in
 * src/shared/lib/epubMetadata.ts.
 */
class VellumEpubModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "VellumEpub"

    /** Resolves the entry as UTF-8 text, or null if the zip has no such entry. */
    @ReactMethod
    fun readZipEntry(zipPath: String, entryName: String, promise: Promise) {
        try {
            ZipFile(zipPath).use { zip ->
                val entry = zip.getEntry(entryName)
                promise.resolve(
                    entry?.let { zip.getInputStream(it).use { s -> s.readBytes().toString(Charsets.UTF_8) } }
                )
            }
        } catch (e: Exception) {
            promise.reject("EPUB_ERROR", "Could not read EPUB: ${e.message}", e)
        }
    }

    /** Writes the entry to destPath; resolves false if the zip has no such entry. */
    @ReactMethod
    fun extractZipEntry(zipPath: String, entryName: String, destPath: String, promise: Promise) {
        try {
            ZipFile(zipPath).use { zip ->
                val entry = zip.getEntry(entryName)
                if (entry == null) {
                    promise.resolve(false)
                } else {
                    zip.getInputStream(entry).use { input ->
                        File(destPath).outputStream().use { input.copyTo(it) }
                    }
                    promise.resolve(true)
                }
            }
        } catch (e: Exception) {
            promise.reject("EPUB_ERROR", "Could not extract $entryName: ${e.message}", e)
        }
    }
}
