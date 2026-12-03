package app.jamcut.studio;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/**
 * The start-up screen shown while the engine starts: the app's name, a progress bar and a status
 * line. When the engine cannot start it shows what happened, the engine's last output, and buttons
 * to restart the engine or copy the details.
 */
final class SplashScreen {
    static final int BG = Color.parseColor("#0f0d10");
    static final int TEXT = Color.parseColor("#f4eef0");
    static final int MUTED = Color.parseColor("#b8acb1");
    static final int ACCENT = Color.parseColor("#bc243c");

    private final Activity activity;
    private final View view;
    private TextView status;
    private ProgressBar spinner;
    private View errorPanel;
    private TextView errorText;
    private TextView errorLog;

    SplashScreen(Activity activity, Runnable onRestart) {
        this.activity = activity;
        this.view = build(onRestart);
    }

    View view() {
        return view;
    }

    void setStatus(String text) {
        status.setText(text);
    }

    /** Fade out once the editor is on screen. `stillHidden` is checked at the end, in case an error came first. */
    void fadeOut(java.util.function.BooleanSupplier stillHidden) {
        view.animate().alpha(0f).setDuration(280).setListener(new AnimatorListenerAdapter() {
            @Override
            public void onAnimationEnd(Animator animation) {
                if (stillHidden.getAsBoolean()) view.setVisibility(View.GONE);
                view.animate().setListener(null);
            }
        }).start();
    }

    void showError(String message, String log) {
        view.animate().cancel();
        view.setAlpha(1f);
        view.setVisibility(View.VISIBLE);
        spinner.setVisibility(View.GONE);
        status.setText("The editor could not start");
        errorText.setText(message);
        errorLog.setText(log);
        errorPanel.setVisibility(View.VISIBLE);
    }

    /** Back to the progress bar, for a restart after an error. */
    void showStarting() {
        errorPanel.setVisibility(View.GONE);
        spinner.setVisibility(View.VISIBLE);
        status.setText("Starting the engine…");
    }

    private View build(Runnable onRestart) {
        LinearLayout column = new LinearLayout(activity);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        column.setPadding(dp(28), dp(48), dp(28), dp(48));

        ImageView icon = new ImageView(activity);
        icon.setImageResource(R.mipmap.ic_launcher);
        column.addView(icon, new LinearLayout.LayoutParams(dp(96), dp(96)));

        TextView title = new TextView(activity);
        title.setText("JamCut Studio");
        title.setTextColor(TEXT);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(22), 0, dp(4));
        column.addView(title);

        TextView tagline = new TextView(activity);
        tagline.setText("Edit videos on this device. No account, no upload.");
        tagline.setTextColor(MUTED);
        tagline.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        tagline.setGravity(Gravity.CENTER);
        column.addView(tagline);

        spinner = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        spinner.setIndeterminate(true);
        spinner.setIndeterminateTintList(ColorStateList.valueOf(ACCENT));
        LinearLayout.LayoutParams bar = new LinearLayout.LayoutParams(dp(220), dp(6));
        bar.topMargin = dp(36);
        column.addView(spinner, bar);

        status = new TextView(activity);
        status.setText("Starting…");
        status.setTextColor(MUTED);
        status.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        status.setGravity(Gravity.CENTER);
        status.setPadding(0, dp(14), 0, 0);
        column.addView(status);

        // Shown only when the engine cannot start: what happened, its last output, and a way out.
        LinearLayout error = new LinearLayout(activity);
        error.setOrientation(LinearLayout.VERTICAL);
        error.setPadding(dp(18), dp(16), dp(18), dp(16));
        GradientDrawable card = new GradientDrawable();
        card.setColor(Color.parseColor("#1e1a1d"));
        card.setCornerRadius(dp(14));
        card.setStroke(dp(1), Color.parseColor("#302a2f"));
        error.setBackground(card);
        errorText = new TextView(activity);
        errorText.setTextColor(TEXT);
        errorText.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        error.addView(errorText);
        errorLog = new TextView(activity);
        errorLog.setTextColor(MUTED);
        errorLog.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        errorLog.setTypeface(Typeface.MONOSPACE);
        errorLog.setTextIsSelectable(true);
        ScrollView logScroll = new ScrollView(activity);
        logScroll.addView(errorLog);
        LinearLayout.LayoutParams logParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(180));
        logParams.topMargin = dp(10);
        error.addView(logScroll, logParams);
        LinearLayout buttons = new LinearLayout(activity);
        buttons.setPadding(0, dp(12), 0, 0);
        Button retry = button("Restart the engine", true);
        retry.setOnClickListener(v -> onRestart.run());
        buttons.addView(retry);
        Button copyLog = button("Copy details", false);
        copyLog.setOnClickListener(v -> {
            ClipboardManager cm = activity.getSystemService(ClipboardManager.class);
            cm.setPrimaryClip(ClipData.newPlainText("JamCut Studio log", errorText.getText() + "\n\n" + errorLog.getText()));
            Toast.makeText(activity, "Copied", Toast.LENGTH_SHORT).show();
        });
        LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        gap.leftMargin = dp(10);
        buttons.addView(copyLog, gap);
        error.addView(buttons);
        error.setVisibility(View.GONE);
        errorPanel = error;
        LinearLayout.LayoutParams errorParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        errorParams.topMargin = dp(24);
        column.addView(error, errorParams);

        ScrollView scroll = new ScrollView(activity);
        scroll.setFillViewport(true);
        scroll.setBackgroundResource(R.drawable.splash_background);
        FrameLayout holder = new FrameLayout(activity);
        FrameLayout.LayoutParams center = new FrameLayout.LayoutParams(Math.min(dp(560), activity.getResources().getDisplayMetrics().widthPixels), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        holder.addView(column, center);
        scroll.addView(holder);
        return scroll;
    }

    private Button button(String label, boolean primary) {
        Button b = new Button(activity);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextColor(primary ? Color.WHITE : TEXT);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(primary ? ACCENT : Color.parseColor("#2f282d"));
        bg.setCornerRadius(dp(10));
        b.setBackground(bg);
        b.setPadding(dp(16), 0, dp(16), 0);
        return b;
    }

    private int dp(int value) {
        return dp(activity, value);
    }

    static int dp(Context context, int value) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, context.getResources().getDisplayMetrics()));
    }
}
