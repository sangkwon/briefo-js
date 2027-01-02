package app.briefo.android

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/** 서버가 거절한 요청. message는 사용자에게 보일 수 있는 서버 안내문 */
class ApiException(val code: Int, message: String) : IOException(message)

object Api {
    /** 일회용 코드를 이 기기의 위젯 토큰으로 바꾼다 */
    fun connect(code: String, deviceName: String): String {
        val body = JSONObject().put("code", code).put("name", deviceName)
        return JSONObject(request("POST", "/api/widget/connect", body = body.toString())).getString("token")
    }

    fun quotes(token: String): String = request("GET", "/api/widget", token)

    fun disconnect(token: String) {
        request("DELETE", "/api/widget", token)
    }

    private fun request(method: String, path: String, token: String? = null, body: String? = null): String {
        val http = URL(BuildConfig.BASE_URL + path).openConnection() as HttpURLConnection
        try {
            http.requestMethod = method
            http.connectTimeout = 15_000
            http.readTimeout = 60_000 // 시세 캐시가 비어 있으면 서버 응답이 수 초 걸린다
            http.instanceFollowRedirects = false // 토큰이 다른 주소로 넘어가지 않게 한다
            http.useCaches = false
            token?.let { http.setRequestProperty("Authorization", "Bearer $it") }
            body?.let {
                http.doOutput = true
                http.setRequestProperty("Content-Type", "application/json")
                http.outputStream.use { out -> out.write(it.toByteArray()) }
            }
            val code = http.responseCode
            val text = (if (code < 400) http.inputStream else http.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (code !in 200..299) {
                val message = runCatching { JSONObject(text).getString("error") }.getOrDefault("서버 오류 (HTTP $code)")
                throw ApiException(code, message)
            }
            return text
        } finally {
            http.disconnect()
        }
    }
}
