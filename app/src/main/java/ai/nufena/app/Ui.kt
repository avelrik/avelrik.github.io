package ai.nufena.app

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.text.util.Linkify
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView

/** Small builders so the screens are drawn in code and stay in one visual language. */
object Ui {

    fun dp(ctx: Context, v: Int): Int = dp(ctx, v.toFloat())

    fun dp(ctx: Context, v: Float): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, ctx.resources.displayMetrics).toInt()

    fun text(ctx: Context, s: CharSequence, size: Float, color: Int): TextView {
        val t = TextView(ctx)
        t.text = s
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
        t.setTextColor(color)
        t.setLineSpacing(dp(ctx, 3).toFloat(), 1f)
        return t
    }

    fun bubble(ctx: Context, s: CharSequence, mine: Boolean): TextView {
        val t = text(ctx, s, 15f, if (mine) Color.parseColor("#F6E6C4") else Color.parseColor("#E8E8EA"))
        t.setBackgroundResource(if (mine) R.drawable.bg_q else R.drawable.bg_a)
        t.setPadding(dp(ctx, 14), dp(ctx, 11), dp(ctx, 14), dp(ctx, 11))
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = dp(ctx, 10)
        lp.gravity = if (mine) Gravity.END else Gravity.START
        lp.leftMargin = if (mine) dp(ctx, 40) else 0
        lp.rightMargin = if (mine) 0 else dp(ctx, 30)
        t.layoutParams = lp
        t.isClickable = false
        Linkify.addLinks(t, Linkify.WEB_URLS)
        return t
    }

    fun codeBlock(ctx: Context, code: String): TextView {
        val t = text(ctx, code, 12.5f, Color.parseColor("#D7D7DE"))
        t.typeface = Typeface.MONOSPACE
        t.setBackgroundResource(R.drawable.bg_code)
        t.setPadding(dp(ctx, 12), dp(ctx, 10), dp(ctx, 12), dp(ctx, 10))
        t.setTextIsSelectable(true)
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = dp(ctx, 10)
        t.layoutParams = lp
        return t
    }

    fun chip(ctx: Context, label: String): TextView {
        val t = text(ctx, label, 13.5f, Color.parseColor("#EE9B00"))
        val bg = GradientDrawable()
        bg.cornerRadius = dp(ctx, 12).toFloat()
        bg.setColor(Color.parseColor("#1D1D20"))
        bg.setStroke(dp(ctx, 1), Color.parseColor("#332A12"))
        t.background = bg
        t.setPadding(dp(ctx, 13), dp(ctx, 9), dp(ctx, 13), dp(ctx, 9))
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.topMargin = dp(ctx, 10)
        lp.gravity = Gravity.START
        t.layoutParams = lp
        t.isClickable = true
        t.isFocusable = true
        return t
    }

    fun row(ctx: Context): LinearLayout {
        val r = LinearLayout(ctx)
        r.orientation = LinearLayout.VERTICAL
        r.setBackgroundResource(R.drawable.bg_card)
        r.setPadding(dp(ctx, 14), dp(ctx, 12), dp(ctx, 14), dp(ctx, 12))
        val lp = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        lp.bottomMargin = dp(ctx, 10)
        r.layoutParams = lp
        r.isClickable = true
        r.isFocusable = true
        return r
    }

    fun space(ctx: Context, h: Int): View {
        val v = View(ctx)
        v.layoutParams = LinearLayout.LayoutParams(1, dp(ctx, h.toFloat()))
        return v
    }
}
