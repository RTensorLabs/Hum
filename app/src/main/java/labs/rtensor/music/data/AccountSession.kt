package labs.rtensor.music.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class AccountState(val connected: Boolean = false, val connecting: Boolean = false,
    val name: String = "", val error: String? = null, val revision: Long = 0)

/** The YouTube web session stays in Android KeyStore-encrypted app storage. */
class AccountSession(context: Context, prefsName: String = "youtube_account", private val keyProvider: () -> SecretKey = ::androidKey) {
    private val prefs = context.getSharedPreferences(prefsName, Context.MODE_PRIVATE)
    @Synchronized fun load(): String? {
        val stored = prefs.getString("credentials", null) ?: return null
        // Android KeyStore can be briefly unavailable (just after boot or an update). That is not
        // tampering: keep the sealed session and report nothing stored for now, never sign out.
        val key = try { keyProvider() } catch (_: Exception) { return null }
        return try {
            val bytes = Base64.decode(stored, Base64.NO_WRAP)
            require(bytes.size > 29 && bytes[0] == 1.toByte())
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes.copyOfRange(1, 13)))
            String(cipher.doFinal(bytes.copyOfRange(13, bytes.size)), Charsets.UTF_8)
        } catch (e: Exception) {
            // Only what can never be opened again is removed: damaged text, or a seal made with a key that is gone.
            // Anything else is the KeyStore failing for now, and must not sign anyone out.
            if (e is IllegalArgumentException || e is javax.crypto.AEADBadTagException || e is android.security.keystore.KeyPermanentlyInvalidatedException) clear()
            null
        }
    }
    @Synchronized fun save(credentials: String) {
        require(credentials.length in 2..32_768)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, keyProvider())
        val sealed = byteArrayOf(1) + cipher.iv + cipher.doFinal(credentials.toByteArray(Charsets.UTF_8))
        check(prefs.edit().putString("credentials", Base64.encodeToString(sealed, Base64.NO_WRAP)).commit())
    }
    /** Whether sealed credentials are stored, without decrypting them. */
    @Synchronized fun isStored(): Boolean = prefs.contains("credentials")
    @Synchronized fun clear() { prefs.edit().clear().commit() }
    companion object {
        private const val ALIAS = "music.youtube.oauth.v1"
        private fun androidKey(): SecretKey {
            val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
            return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
                init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
            }.generateKey()
        }
    }
}
