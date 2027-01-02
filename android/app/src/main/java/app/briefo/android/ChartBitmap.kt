package app.briefo.android

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path

// 위젯은 직접 그리기를 지원하지 않아 그래프를 비트맵으로 만든다.
// 검정으로 그리고 색은 위젯에서 입혀(tint) 밝은·어두운 화면이 바뀌어도 다시 만들지 않는다.

private fun paint(density: Float, widthDp: Float) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    color = Color.BLACK
    style = Paint.Style.STROKE
    strokeWidth = widthDp * density
    strokeCap = Paint.Cap.ROUND
    strokeJoin = Paint.Join.ROUND
}

private inline fun draw(width: Int, height: Int, block: Canvas.() -> Unit): Bitmap =
    Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).also { Canvas(it).block() }

/** 당일 가격 선 */
fun lineBitmap(chart: Chart, width: Int, height: Int, density: Float): Bitmap = draw(width, height) {
    val paint = paint(density, 1.5f)
    val pad = paint.strokeWidth
    fun x(p: Point) = pad + p.x * (width - 2 * pad)
    fun y(p: Point) = pad + p.y * (height - 2 * pad)
    for (line in chart.lines) {
        if (line.size == 1) {
            drawPoint(x(line[0]), y(line[0]), paint)
            continue
        }
        val path = Path()
        line.forEachIndexed { i, p -> if (i == 0) path.moveTo(x(p), y(p)) else path.lineTo(x(p), y(p)) }
        drawPath(path, paint)
    }
}

/** 전일 종가 점선 */
fun baseBitmap(base: Float, width: Int, height: Int, density: Float): Bitmap = draw(width, height) {
    val paint = paint(density, 1f).apply {
        alpha = 150
        strokeCap = Paint.Cap.BUTT
        pathEffect = DashPathEffect(floatArrayOf(3 * density, 3 * density), 0f)
    }
    val pad = 1.5f * density
    val y = pad + base * (height - 2 * pad)
    drawLine(0f, y, width.toFloat(), y, paint)
}
