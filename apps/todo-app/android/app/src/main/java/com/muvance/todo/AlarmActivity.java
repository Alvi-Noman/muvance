package com.muvance.todo;

import android.app.Activity;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.text.DateFormat;
import java.util.Date;

/**
 * The full-screen alarm for a ringing task: the time, the task, and Snooze / Done (and Open). It
 * shows over the lock screen and turns the screen on. Done and Snooze press Chrome's own buttons
 * on the site's notification, so the To-do site ticks the task off or snoozes it.
 */
@SuppressWarnings("deprecation") // getParcelableExtra(String): the typed one needs Android 13.
public class AlarmActivity extends Activity {
    static final String ACTION_DONE = "com.muvance.todo.DONE";
    static final String ACTION_SNOOZE = "com.muvance.todo.SNOOZE";
    static final String EXTRA_TAG = "tag";
    static final String EXTRA_ID = "id";
    static final String EXTRA_TASK = "task";
    static final String EXTRA_WHEN = "when";
    static final String EXTRA_DONE = "done";
    static final String EXTRA_SNOOZE = "snooze";
    static final String EXTRA_OPEN = "open";

    private static final int BACKGROUND = 0xFF121212;
    private static final int ACCENT = 0xFF2F5BFF;
    private static final int GREY = 0xFF2A2A2E;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private String tag;
    private int id;

    /** Closes this screen once the alarm stops (acted on elsewhere, swiped away, timed out). */
    private final Runnable watch = new Runnable() {
        @Override
        public void run() {
            if (tag != null && !TaskAlarms.isShowing(AlarmActivity.this, tag, id)) {
                RingPlayer.stop(AlarmActivity.this, tag);
                finish();
                return;
            }
            handler.postDelayed(this, 1000);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        showOverLockScreen();
        handle(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handle(intent);
    }

    private void handle(Intent intent) {
        tag = intent.getStringExtra(EXTRA_TAG);
        id = intent.getIntExtra(EXTRA_ID, 0);
        if (ACTION_DONE.equals(intent.getAction())) {
            press(EXTRA_DONE, false);
            return;
        }
        if (ACTION_SNOOZE.equals(intent.getAction())) {
            press(EXTRA_SNOOZE, false);
            return;
        }
        setContentView(buildScreen(intent));
        handler.removeCallbacks(watch);
        handler.postDelayed(watch, 1000);
    }

    @SuppressWarnings("deprecation")
    private void showOverLockScreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(BACKGROUND);
        getWindow().setNavigationBarColor(BACKGROUND);
    }

    /**
     * Stops ringing and presses one of Chrome's buttons. With the app closed, the site does Done
     * and Snooze on the server, so both work from the lock screen; Open unlocks first.
     */
    private void press(String which, boolean unlock) {
        PendingIntent chrome = getIntent().getParcelableExtra(which);
        if (tag != null) TaskAlarms.stop(this, tag, id);
        handler.removeCallbacks(watch);
        Runnable send = () -> {
            if (chrome != null) {
                try {
                    chrome.send();
                } catch (PendingIntent.CanceledException ignored) {
                    // The site's notification is gone: it was already dealt with.
                }
            }
            finish();
        };
        if (unlock) unlockThen(send);
        else send.run();
    }

    /** Unlocks the phone (if needed) and opens the task in the app. */
    private void open() {
        press(EXTRA_OPEN, true);
    }

    private void unlockThen(Runnable then) {
        KeyguardManager keyguard = getSystemService(KeyguardManager.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && keyguard != null
                && keyguard.isKeyguardLocked()) {
            keyguard.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    then.run();
                }

                @Override
                public void onDismissCancelled() {
                    // Still locked: go ahead; the phone asks to unlock first.
                    then.run();
                }
            });
        } else {
            then.run();
        }
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(watch);
        super.onDestroy();
    }

    /* The screen ---------------------------------------------------------------------------- */

    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v,
                getResources().getDisplayMetrics()));
    }

    private View buildScreen(Intent intent) {
        String task = intent.getStringExtra(EXTRA_TASK);
        String when = intent.getStringExtra(EXTRA_WHEN);
        boolean canSnooze = intent.getParcelableExtra(EXTRA_SNOOZE) != null;
        boolean canDone = intent.getParcelableExtra(EXTRA_DONE) != null;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(BACKGROUND);
        root.setPadding(dp(28), dp(72), dp(28), dp(48));

        root.addView(text("Muvance To-do", 15, 0x99FFFFFF, false));

        TextView clock = text(DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date()),
                64, Color.WHITE, false);
        clock.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        LinearLayout.LayoutParams clockLp = wrap();
        clockLp.topMargin = dp(8);
        root.addView(clock, clockLp);

        // The To-do tick in a soft pulsing ring.
        FrameLayout ring = new FrameLayout(this);
        GradientDrawable halo = new GradientDrawable();
        halo.setShape(GradientDrawable.OVAL);
        halo.setColor(0x222F5BFF);
        halo.setStroke(dp(2), 0x662F5BFF);
        ring.setBackground(halo);
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.mipmap.ic_launcher_round);
        ring.addView(icon, new FrameLayout.LayoutParams(dp(88), dp(88), Gravity.CENTER));
        LinearLayout.LayoutParams ringLp = new LinearLayout.LayoutParams(dp(136), dp(136));
        ringLp.topMargin = dp(36);
        root.addView(ring, ringLp);
        ring.animate().scaleX(1.08f).scaleY(1.08f).setDuration(700).withEndAction(new Runnable() {
            boolean out = true;

            @Override
            public void run() {
                if (isFinishing()) return;
                out = !out;
                float s = out ? 1.08f : 1f;
                ring.animate().scaleX(s).scaleY(s).setDuration(700).withEndAction(this).start();
            }
        }).start();

        TextView name = text(task == null || task.isEmpty() ? "Task reminder" : task, 26, Color.WHITE, true);
        name.setGravity(Gravity.CENTER);
        name.setMaxLines(4);
        LinearLayout.LayoutParams nameLp = wrap();
        nameLp.topMargin = dp(28);
        root.addView(name, nameLp);
        if (when != null && !when.isEmpty()) {
            TextView w = text(when, 15, 0x99FFFFFF, false);
            w.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams wLp = wrap();
            wLp.topMargin = dp(6);
            root.addView(w, wLp);
        }

        root.addView(new View(this), new LinearLayout.LayoutParams(0, 0, 1f));

        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        if (canSnooze) buttons.addView(pill("Snooze 10 min", GREY, v -> press(EXTRA_SNOOZE, false)), weight());
        if (canSnooze && canDone) buttons.addView(new View(this), new LinearLayout.LayoutParams(dp(12), 1));
        if (canDone) buttons.addView(pill("Done", ACCENT, v -> press(EXTRA_DONE, false)), weight());
        root.addView(buttons, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        TextView openLink = text("Open the task", 15, 0xB3FFFFFF, false);
        openLink.setPadding(dp(16), dp(14), dp(16), dp(6));
        openLink.setOnClickListener(v -> open());
        root.addView(openLink, wrap());

        TextView stop = text("Stop ringing", 13, 0x66FFFFFF, false);
        stop.setPadding(dp(16), dp(4), dp(16), dp(4));
        stop.setOnClickListener(v -> {
            if (tag != null) RingPlayer.stop(this, tag);
            v.setVisibility(View.GONE);
        });
        root.addView(stop, wrap());
        return root;
    }

    private LinearLayout.LayoutParams wrap() {
        return new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    }

    private LinearLayout.LayoutParams weight() {
        return new LinearLayout.LayoutParams(0, dp(60), 1f);
    }

    private TextView text(String value, float sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(value);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setMaxLines(2);
        if (bold) t.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        return t;
    }

    private View pill(String label, int color, View.OnClickListener onClick) {
        TextView b = text(label, 17, Color.WHITE, true);
        b.setGravity(Gravity.CENTER);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(30));
        bg.setColor(color);
        b.setBackground(bg);
        b.setOnClickListener(onClick);
        return b;
    }
}
