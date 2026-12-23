package com.somniel.sur.metabolic

// Native Health Connect bridge for the SUR thin container. Implements the
// exact calls MeTABolic's web bundle makes through Capacitor.Plugins.Health
// (see sur/shared/health-shim.js + sur/HEALTH-BRIDGE.md), read-only, for the
// nine scopes public/wearables.mjs requests: steps, sleep,
// restingHeartRate, weight, calories, heartRateVariability, bodyFat,
// oxygenSaturation, workouts. No permission / no Health Connect => empty
// results, never a crash and never fabricated data.
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.BodyFatRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import kotlin.reflect.KClass

class HealthBridge(private val activity: Activity, private val web: WebView) {
    private val scope = CoroutineScope(Dispatchers.IO)
    private val contract = PermissionController.createRequestPermissionResultContract()
    @Volatile private var pendingAuth: String? = null
    @Volatile private var pendingScopes: List<String> = emptyList()

    companion object {
        const val REQUEST_CODE = 4711
        // Scope name (wearables.mjs) -> Health Connect record class.
        val RECORDS: Map<String, KClass<out Record>> = mapOf(
            "steps" to StepsRecord::class,
            "sleep" to SleepSessionRecord::class,
            "restingHeartRate" to RestingHeartRateRecord::class,
            "weight" to WeightRecord::class,
            "calories" to ActiveCaloriesBurnedRecord::class,
            "heartRateVariability" to HeartRateVariabilityRmssdRecord::class,
            "bodyFat" to BodyFatRecord::class,
            "oxygenSaturation" to OxygenSaturationRecord::class,
            "workouts" to ExerciseSessionRecord::class
        )
    }

    private fun client(): HealthConnectClient? = try {
        if (HealthConnectClient.getSdkStatus(activity) == HealthConnectClient.SDK_AVAILABLE)
            HealthConnectClient.getOrCreate(activity) else null
    } catch (e: Exception) { null }

    private fun reply(id: String, ok: Boolean, value: Any?, error: String?) {
        val payload = JSONObject().put("ok", ok)
        if (ok) payload.put("value", value ?: JSONObject.NULL)
        if (error != null) payload.put("error", error)
        val js = "window.__surHealthResolve(" + JSONObject.quote(id) + "," +
            JSONObject.quote(payload.toString()) + ")"
        activity.runOnUiThread {
            // A page may navigate while Health Connect is processing a request.
            // Never deliver personal measurements to another origin.
            val url = web.url?.let(Uri::parse)
            if (url != null && url.scheme == "https" && url.host == "localhost" &&
                url.userInfo == null && (url.port == -1 || url.port == 443)) {
                web.evaluateJavascript(js, null)
            }
        }
    }

    @JavascriptInterface
    fun call(id: String, method: String, argsJson: String) {
        val args = try { JSONObject(argsJson) } catch (e: Exception) { JSONObject() }
        when (method) {
            "isAvailable" -> reply(id, true,
                JSONObject().put("available", client() != null), null)
            "requestAuthorization" -> requestAuthorization(id, args)
            "checkAuthorization" -> scope.launch {
                try { reply(id, true, authStatus(scopesOf(args)), null) }
                catch (e: Exception) { reply(id, true, emptyAuth(scopesOf(args)), null) }
            }
            "queryAggregated" -> scope.launch {
                try { reply(id, true, aggregated(args), null) }
                catch (e: Exception) { reply(id, true, JSONObject().put("samples", JSONArray()), null) }
            }
            "readSamples" -> scope.launch {
                try { reply(id, true, samples(args), null) }
                catch (e: Exception) { reply(id, true, JSONObject().put("samples", JSONArray()), null) }
            }
            "queryWorkouts" -> scope.launch {
                try { reply(id, true, workouts(args), null) }
                catch (e: Exception) { reply(id, true, JSONObject().put("workouts", JSONArray()), null) }
            }
            else -> reply(id, false, null, "unknown health method: $method")
        }
    }

    private fun scopesOf(args: JSONObject): List<String> {
        val read = args.optJSONArray("read") ?: return RECORDS.keys.toList()
        return (0 until read.length()).map { read.optString(it) }.filter { RECORDS.containsKey(it) }
    }

    private fun emptyAuth(scopes: List<String>): JSONObject =
        JSONObject().put("granted", JSONArray()).put("denied", JSONArray(scopes))

    private suspend fun authStatus(scopes: List<String>): JSONObject {
        val c = client() ?: return emptyAuth(scopes)
        val grantedPerms = c.permissionController.getGrantedPermissions()
        val granted = scopes.filter {
            grantedPerms.contains(HealthPermission.getReadPermission(RECORDS.getValue(it)))
        }
        return JSONObject().put("granted", JSONArray(granted))
            .put("denied", JSONArray(scopes - granted.toSet()))
    }

    private fun requestAuthorization(id: String, args: JSONObject) {
        val scopes = scopesOf(args)
        val c = client()
        if (c == null) { reply(id, true, emptyAuth(scopes), null); return }
        scope.launch {
            try {
                val grantedPerms = c.permissionController.getGrantedPermissions()
                val wanted = scopes.map { HealthPermission.getReadPermission(RECORDS.getValue(it)) }.toSet()
                if (grantedPerms.containsAll(wanted)) {
                    reply(id, true, authStatus(scopes), null); return@launch
                }
                pendingAuth = id; pendingScopes = scopes
                activity.runOnUiThread {
                    try {
                        activity.startActivityForResult(contract.createIntent(activity, wanted), REQUEST_CODE)
                    } catch (e: Exception) {
                        pendingAuth = null
                        reply(id, true, emptyAuth(scopes), null)
                    }
                }
            } catch (e: Exception) { reply(id, true, emptyAuth(scopes), null) }
        }
    }

    // Called from MainActivity.onActivityResult. Denial is not an error:
    // resolve with whatever was granted so the app degrades gracefully.
    fun onPermissionResult(resultCode: Int, data: Intent?) {
        val id = pendingAuth ?: return
        val scopes = pendingScopes
        pendingAuth = null; pendingScopes = emptyList()
        scope.launch {
            try {
                contract.parseResult(resultCode, data)
                reply(id, true, authStatus(scopes), null)
            } catch (e: Exception) { reply(id, true, emptyAuth(scopes), null) }
        }
    }

    private fun range(args: JSONObject): TimeRangeFilter {
        val start = Instant.parse(args.getString("startDate"))
        val end = Instant.parse(args.getString("endDate"))
        return TimeRangeFilter.between(start, if (end.isAfter(start)) end else start.plusSeconds(1))
    }

    private suspend fun aggregated(args: JSONObject): JSONObject {
        val out = JSONObject().put("samples", JSONArray())
        val c = client() ?: return out
        val type = args.optString("dataType")
        val metric = when (type) {
            "steps" -> StepsRecord.COUNT_TOTAL
            "calories" -> ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL
            "restingHeartRate" -> RestingHeartRateRecord.BPM_AVG
            "weight" -> WeightRecord.WEIGHT_AVG
            else -> return out
        }
        val result = c.aggregate(AggregateRequest(setOf(metric), range(args)))
        val value: Double? = when (type) {
            "steps" -> result[StepsRecord.COUNT_TOTAL]?.toDouble()
            "calories" -> result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories
            "restingHeartRate" -> result[RestingHeartRateRecord.BPM_AVG]?.toDouble()
            "weight" -> result[WeightRecord.WEIGHT_AVG]?.inKilograms
            else -> null
        }
        if (value != null && value.isFinite() && value >= 0) {
            out.getJSONArray("samples").put(JSONObject()
                .put("value", value)
                .put("startDate", args.optString("startDate"))
                .put("endDate", args.optString("endDate")))
        }
        return out
    }

    private suspend fun samples(args: JSONObject): JSONObject {
        val arr = JSONArray()
        val out = JSONObject().put("samples", arr)
        val c = client() ?: return out
        val limit = args.optInt("limit", 1000).coerceIn(1, 5000)
        when (args.optString("dataType")) {
            "sleep" -> {
                val res = c.readRecords(ReadRecordsRequest(
                    SleepSessionRecord::class, range(args), ascendingOrder = true, pageSize = limit))
                for (s in res.records) {
                    val stages = JSONArray()
                    var asleepMs = 0L
                    for (st in s.stages) {
                        val name = stageName(st.stage)
                        if (name in setOf("deep", "light", "rem", "sleeping"))
                            asleepMs += st.endTime.toEpochMilli() - st.startTime.toEpochMilli()
                        stages.put(JSONObject()
                            .put("sleepState", name)
                            .put("startDate", st.startTime.toString())
                            .put("endDate", st.endTime.toString()))
                    }
                    val hours = if (stages.length() > 0) asleepMs / 3600000.0
                        else (s.endTime.toEpochMilli() - s.startTime.toEpochMilli()) / 3600000.0
                    val sample = JSONObject()
                        .put("value", hours)
                        .put("startDate", s.startTime.toString())
                        .put("endDate", s.endTime.toString())
                    if (stages.length() > 0) sample.put("sleepStages", stages)
                    else sample.put("sleepState", "sleeping")
                    arr.put(sample)
                }
            }
            "heartRateVariability" -> {
                val res = c.readRecords(ReadRecordsRequest(
                    HeartRateVariabilityRmssdRecord::class, range(args), ascendingOrder = true, pageSize = limit))
                for (r in res.records) arr.put(point(r.heartRateVariabilityMillis, r.time))
            }
            "bodyFat" -> {
                val res = c.readRecords(ReadRecordsRequest(
                    BodyFatRecord::class, range(args), ascendingOrder = true, pageSize = limit))
                for (r in res.records) arr.put(point(r.percentage.value, r.time))
            }
            "oxygenSaturation" -> {
                val res = c.readRecords(ReadRecordsRequest(
                    OxygenSaturationRecord::class, range(args), ascendingOrder = true, pageSize = limit))
                for (r in res.records) arr.put(point(r.percentage.value, r.time))
            }
        }
        return out
    }

    private fun point(value: Double, time: Instant): JSONObject = JSONObject()
        .put("value", value).put("startDate", time.toString()).put("endDate", time.toString())

    private fun stageName(stage: Int): String = when (stage) {
        SleepSessionRecord.STAGE_TYPE_DEEP -> "deep"
        SleepSessionRecord.STAGE_TYPE_LIGHT -> "light"
        SleepSessionRecord.STAGE_TYPE_REM -> "rem"
        SleepSessionRecord.STAGE_TYPE_AWAKE, SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED -> "awake"
        SleepSessionRecord.STAGE_TYPE_OUT_OF_BED -> "inBed"
        SleepSessionRecord.STAGE_TYPE_SLEEPING -> "sleeping"
        else -> "unknown"
    }

    private suspend fun workouts(args: JSONObject): JSONObject {
        val arr = JSONArray()
        val out = JSONObject().put("workouts", arr)
        val c = client() ?: return out
        val limit = args.optInt("limit", 1000).coerceIn(1, 5000)
        val res = c.readRecords(ReadRecordsRequest(
            ExerciseSessionRecord::class, range(args), ascendingOrder = true, pageSize = limit))
        for (w in res.records) arr.put(JSONObject()
            .put("startDate", w.startTime.toString())
            .put("endDate", w.endTime.toString())
            .put("workoutType", exerciseName(w.exerciseType)))
        return out
    }

    // Health Connect ExerciseSessionRecord type constants (subset the app
    // only displays as a session count; unknown types stay honest).
    private fun exerciseName(type: Int): String = when (type) {
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> "running"
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "walking"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING -> "cycling"
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL,
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "swimming"
        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING -> "strengthTraining"
        ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "yoga"
        ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "hiking"
        else -> "exercise-$type"
    }
}
