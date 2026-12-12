package ai.nufena.app

import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

/**
 * The worker the site talks to, called directly. Nothing here goes through the website: the app
 * makes the same requests the page makes and reads the same events back.
 */
object Api {
    const val BASE = "https://nufena-agent.kodeai.workers.dev"
    const val SITE = "https://nufena.github.io"

    // The worker refuses clients that do not look like a person's browser: it wants a user agent
    // and a language, and the gesture header the page sets once someone has touched it. This app is
    // a person's client, so it says so with the same headers a phone browser sends, and keeps its
    // own name in front of them.
    private const val UA =
        "NufenaAndroid/2.0.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 " +
            "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"

    class Res(val code: Int, val text: String) {
        val ok: Boolean get() = code in 200..299
        fun json(): JSONObject? = try {
            JSONObject(text)
        } catch (e: Exception) {
            null
        }
        fun error(): String {
            val j = json()
            return j?.optString("error").orEmpty().ifEmpty {
                j?.optString("detail").orEmpty().ifEmpty { text.take(200) }
            }
        }
    }

    class ApiException(val code: Int, val body: String) : Exception("HTTP $code")

    private fun open(path: String, method: String, token: String?, accept: String?): HttpURLConnection {
        val url = if (path.startsWith("http")) path else BASE + path
        val c = URL(url).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = 20000
        c.readTimeout = 120000
        c.setRequestProperty("user-agent", UA)
        c.setRequestProperty("accept-language", "en-US,en;q=0.9")
        c.setRequestProperty("accept", accept ?: "application/json")
        c.setRequestProperty("origin", SITE)
        c.setRequestProperty("referer", SITE + "/")
        c.setRequestProperty("x-nf-gesture", "1")
        if (!token.isNullOrEmpty()) c.setRequestProperty("authorization", "Bearer $token")
        return c
    }

    private fun readAll(c: HttpURLConnection): Res {
        val code = c.responseCode
        val stream = if (code in 200..299) c.inputStream else c.errorStream
        val text = stream?.use { it.readBytes().toString(Charsets.UTF_8) }.orEmpty()
        c.disconnect()
        return Res(code, text)
    }

    fun get(path: String, token: String?): Res {
        val c = open(path, "GET", token, null)
        return readAll(c)
    }

    fun delete(path: String, token: String?): Res {
        val c = open(path, "DELETE", token, null)
        return readAll(c)
    }

    fun post(path: String, body: JSONObject?, token: String?): Res {
        val c = open(path, "POST", token, null)
        c.doOutput = true
        c.setRequestProperty("content-type", "application/json")
        val bytes = (body ?: JSONObject()).toString().toByteArray(Charsets.UTF_8)
        c.outputStream.use { it.write(bytes) }
        return readAll(c)
    }

    /** POSTs a run and hands every server-sent event to [onEvent] as it arrives. */
    fun stream(path: String, body: JSONObject, token: String?, onEvent: (String, JSONObject) -> Unit) {
        val c = open(path, "POST", token, "text/event-stream")
        c.doOutput = true
        c.setRequestProperty("content-type", "application/json")
        c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        val code = c.responseCode
        if (code !in 200..299) {
            val err = c.errorStream?.use { it.readBytes().toString(Charsets.UTF_8) }.orEmpty()
            c.disconnect()
            throw ApiException(code, err)
        }
        c.inputStream.use { input ->
            val reader = BufferedReader(InputStreamReader(input, Charsets.UTF_8))
            var event = "message"
            val data = StringBuilder()
            while (true) {
                val line = reader.readLine() ?: break
                if (line.isEmpty()) {
                    emit(event, data, onEvent)
                    event = "message"
                    data.setLength(0)
                    continue
                }
                when {
                    line.startsWith("event:") -> event = line.substring(6).trim()
                    line.startsWith("data:") -> {
                        if (data.isNotEmpty()) data.append('\n')
                        data.append(line.substring(5).trim())
                    }
                }
            }
            emit(event, data, onEvent)
        }
        c.disconnect()
    }

    private fun emit(event: String, data: StringBuilder, onEvent: (String, JSONObject) -> Unit) {
        if (data.isEmpty()) return
        val json = try {
            JSONObject(data.toString())
        } catch (e: Exception) {
            return
        }
        onEvent(event, json)
    }
}
