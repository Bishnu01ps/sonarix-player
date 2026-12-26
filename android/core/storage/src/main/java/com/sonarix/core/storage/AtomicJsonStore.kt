package com.sonarix.core.storage

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.io.FileOutputStream
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Atomic, corruption-resistant local JSON file store.
 * Writes temp file -> fsync -> backs up prior file -> atomic rename. Zero SQLite/Room used.
 */
object AtomicJsonStore {
    val json = Json { ignoreUnknownKeys = true; prettyPrint = true; encodeDefaults = true }

    fun writeTextAtomically(target: File, content: String) {
        target.parentFile?.mkdirs()
        val tmp = File(target.parentFile, ".${target.name}.tmp")
        FileOutputStream(tmp).use { out ->
            out.write(content.toByteArray(Charsets.UTF_8))
            out.flush()
            out.fd.sync()
        }
        if (target.exists()) {
            runCatching { target.copyTo(File(target.parentFile, "${target.name}.bak"), overwrite = true) }
        }
        if (!tmp.renameTo(target)) {
            tmp.copyTo(target, overwrite = true)
            tmp.delete()
        }
    }

    inline fun <reified T> writeJson(target: File, value: T) {
        writeTextAtomically(target, json.encodeToString(value))
    }

    inline fun <reified T> readJson(target: File, fallback: T): T {
        val candidates = listOf(target, File(target.parentFile, "${target.name}.bak"))
        for (file in candidates) {
            if (!file.exists()) continue
            runCatching { return json.decodeFromString<T>(file.readText(Charsets.UTF_8)) }
        }
        return fallback
    }

    fun sha256Hex(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(65536)
            var n: Int
            while (input.read(buf).also { n = it } != -1) {
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}

/**
 * Android Keystore-backed AES-256-GCM vault protecting scoped device credentials.
 */
class KeystoreTokenVault(context: Context) {
    private val alias = "sonarix_device_token_key"
    private val vaultFile = File(context.noBackupFilesDir, "device_token.vault")

    private fun getOrCreateKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(alias, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(
            KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        )
        return gen.generateKey()
    }

    fun saveToken(token: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
        val enc = Base64.encodeToString(cipher.doFinal(token.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
        AtomicJsonStore.writeTextAtomically(vaultFile, "$iv:$enc")
    }

    fun readToken(): String? {
        if (!vaultFile.exists()) return null
        return runCatching {
            val parts = vaultFile.readText(Charsets.UTF_8).trim().split(":")
            val iv = Base64.decode(parts[0], Base64.NO_WRAP)
            val data = Base64.decode(parts[1], Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
            String(cipher.doFinal(data), Charsets.UTF_8)
        }.getOrNull()
    }

    fun clear() {
        vaultFile.delete()
    }
}
