package com.muvance.chat;

import android.app.Activity;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * The full-screen incoming call: who's calling, and Answer / Decline. It shows over the lock screen
 * and turns the screen on. The ringing itself is the notification's (see CallAlerts), so it stops
 * as soon as the notification goes, wherever the call was answered.
 */
@SuppressWarnings("deprecation") // getParcelableExtra(String): the typed one needs Android 13.
public class IncomingCallActivity extends Activity {
    static final String ACTION_ANSWER = "com.muvance.chat.ANSWER";
    static final String ACTION_DECLINE = "com.muvance.chat.DECLINE";
    static final String EXTRA_TAG = "tag";
    static final String EXTRA_ID = "id";
    static final String EXTRA_SPACE = "space";
    static final String EXTRA_CALL = "call";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_CALLER = "caller";
    static final String EXTRA_PICTURE = "picture";
    static final String EXTRA_DECLINE = "decline";

    private static final int BACKGROUND = 0xFF111318;
    private static final int GREEN = 0xFF10B981;
    private static final int RED = 0xFFEF4444;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private String tag;
    private int id;

    /** Closes this screen once the call stops ringing (answered elsewhere, declined, missed). */
    private final Runnable watch = new Runnable() {
        @Override
        public void run() {
            if (tag != null && !CallAlerts.isRinging(IncomingCallActivity.this, tag, id)) {
                RingPlayer.stop(IncomingCallActivity.this, tag);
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
        if (ACTION_ANSWER.equals(intent.getAction())) {
            answer();
            return;
        }
        if (ACTION_DECLINE.equals(intent.getAction())) {
            decline();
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

    /** Stops the ringing, unlocks the phone if needed, and opens the call in the app. */
    private void answer() {
        String space = getIntent().getStringExtra(EXTRA_SPACE);
        String call = getIntent().getStringExtra(EXTRA_CALL);
        if (tag != null) CallAlerts.stop(this, tag, id);
        handler.removeCallbacks(watch);
        Runnable open = () -> {
            if (space != null && call != null) {
                Intent view = new Intent(Intent.ACTION_VIEW, CallAlerts.answerUrl(space, call))
                        .setPackage(getPackageName())
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(view);
            }
            finish();
        };
        KeyguardManager keyguard = getSystemService(KeyguardManager.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && keyguard != null
                && keyguard.isKeyguardLocked()) {
            keyguard.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    open.run();
                }

                @Override
                public void onDismissCancelled() {
                    // Still locked: open it anyway; the phone asks to unlock first.
                    open.run();
                }
            });
        } else {
            open.run();
        }
    }

    /** Tells the site (through Chrome's own button), and stops ringing here. */
    private void decline() {
        PendingIntent chrome = getIntent().getParcelableExtra(EXTRA_DECLINE);
        if (chrome != null) {
            try {
                chrome.send();
            } catch (PendingIntent.CanceledException ignored) {
                // Chrome's notification is gone: the call has already ended.
            }
        }
        if (tag != null) CallAlerts.stop(this, tag, id);
        handler.removeCallbacks(watch);
        finish();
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
        String title = intent.getStringExtra(EXTRA_TITLE);
        String caller = intent.getStringExtra(EXTRA_CALLER);
        Icon picture = intent.getParcelableExtra(EXTRA_PICTURE);
        boolean video = title != null && title.contains("video");

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(BACKGROUND);
        root.setPadding(dp(24), dp(72), dp(24), dp(56));

        TextView kind = text(video ? "Incoming video call" : "Incoming voice call", 15, 0x99FFFFFF, false);
        root.addView(kind);

        // The caller's picture (or their initials), in a soft green ring.
        FrameLayout ring = new FrameLayout(this);
        GradientDrawable halo = new GradientDrawable();
        halo.setShape(GradientDrawable.OVAL);
        halo.setColor(0x2210B981);
        halo.setStroke(dp(2), 0x6610B981);
        ring.setBackground(halo);
        ring.setPadding(dp(10), dp(10), dp(10), dp(10));
        LinearLayout.LayoutParams ringLp = new LinearLayout.LayoutParams(dp(152), dp(152));
        ringLp.topMargin = dp(48);
        View face;
        if (picture != null) {
            ImageView image = new ImageView(this);
            image.setImageIcon(picture);
            image.setScaleType(ImageView.ScaleType.CENTER_CROP);
            face = image;
        } else {
            TextView initials = text(initials(caller), 44, 0xFF1F7A54, true);
            initials.setGravity(Gravity.CENTER);
            GradientDrawable circle = new GradientDrawable();
            circle.setShape(GradientDrawable.OVAL);
            circle.setColor(0xFFE7F5EE);
            initials.setBackground(circle);
            face = initials;
        }
        face.setClipToOutline(true);
        face.setOutlineProvider(new ViewOutlineProvider() {
            @Override
            public void getOutline(View view, Outline outline) {
                outline.setOval(0, 0, view.getWidth(), view.getHeight());
            }
        });
        ring.addView(face, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        root.addView(ring, ringLp);

        TextView name = text(caller == null || caller.isEmpty() ? "Muvance Chat" : caller, 30, Color.WHITE, true);
        LinearLayout.LayoutParams nameLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        nameLp.topMargin = dp(28);
        name.setGravity(Gravity.CENTER);
        root.addView(name, nameLp);
        root.addView(text("Muvance Chat", 14, 0x80FFFFFF, false));

        View spacer = new View(this);
        root.addView(spacer, new LinearLayout.LayoutParams(0, 0, 1f));

        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        buttons.setGravity(Gravity.CENTER);
        buttons.addView(button(R.drawable.ic_call_end, RED, "Decline", v -> decline()));
        View gap = new View(this);
        buttons.addView(gap, new LinearLayout.LayoutParams(dp(96), 1));
        buttons.addView(button(R.drawable.ic_call, GREEN, "Answer", v -> answer()));
        root.addView(buttons);
        return root;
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

    private View button(int icon, int color, String label, View.OnClickListener onClick) {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        ImageButton b = new ImageButton(this);
        b.setImageResource(icon);
        b.setContentDescription(label);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(color);
        b.setBackground(bg);
        b.setScaleType(ImageView.ScaleType.CENTER);
        b.setOnClickListener(onClick);
        column.addView(b, new LinearLayout.LayoutParams(dp(72), dp(72)));
        TextView t = text(label, 14, 0xB3FFFFFF, false);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(10);
        column.addView(t, lp);
        return column;
    }

    private static String initials(String name) {
        if (name == null || name.trim().isEmpty()) return "?";
        String[] parts = name.trim().split("\\s+");
        String first = parts[0].substring(0, 1);
        String second = parts.length > 1 && !parts[1].equals("in") ? parts[1].substring(0, 1) : "";
        return (first + second).toUpperCase();
    }
}
