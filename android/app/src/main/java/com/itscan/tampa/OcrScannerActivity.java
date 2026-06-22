package com.itscan.tampa;

import android.content.res.ColorStateList;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class OcrScannerActivity extends AppCompatActivity {
    private static WeakReference<OcrScannerActivity> activeInstance = new WeakReference<>(null);

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ItsOcrConsensus consensus = new ItsOcrConsensus();
    private final TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
    private ExecutorService cameraExecutor;
    private ProcessCameraProvider cameraProvider;
    private Camera camera;
    private boolean analyzing;
    private boolean analysisPaused;
    private boolean torchEnabled;
    private String currentIts = "";
    private String suppressedIts = "";
    private int suppressedAbsentFrames;

    private TextView statusView;
    private TextView resultView;
    private EditText nameInput;
    private Button submitButton;
    private Button torchButton;
    private LinearLayout choiceContainer;

    static OcrScannerActivity getActiveInstance() {
        return activeInstance.get();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        activeInstance = new WeakReference<>(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        cameraExecutor = Executors.newSingleThreadExecutor();
        buildUi();
        startCamera();
    }

    @Override
    protected void onResume() {
        super.onResume();
        ItsOcrScannerPlugin.emitResumed();
    }

    private void buildUi() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        PreviewView previewView = new PreviewView(this);
        previewView.setImplementationMode(PreviewView.ImplementationMode.PERFORMANCE);
        root.addView(previewView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(new GuideOverlay(this), new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        Button closeButton = compactButton("Close");
        closeButton.setOnClickListener(view -> finish());
        FrameLayout.LayoutParams closeParams = new FrameLayout.LayoutParams(dp(88), dp(48), Gravity.TOP | Gravity.START);
        closeParams.setMargins(dp(16), dp(20), 0, 0);
        root.addView(closeButton, closeParams);

        torchButton = compactButton("Torch");
        torchButton.setOnClickListener(view -> toggleTorch());
        FrameLayout.LayoutParams torchParams = new FrameLayout.LayoutParams(dp(88), dp(48), Gravity.TOP | Gravity.END);
        torchParams.setMargins(0, dp(20), dp(16), 0);
        root.addView(torchButton, torchParams);

        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(18), dp(16), dp(18), dp(20));
        panel.setBackgroundColor(Color.rgb(247, 252, 248));

        statusView = textView("Starting camera...", 18, true);
        panel.addView(statusView, matchWrap());

        choiceContainer = new LinearLayout(this);
        choiceContainer.setOrientation(LinearLayout.VERTICAL);
        choiceContainer.setVisibility(View.GONE);
        panel.addView(choiceContainer, matchWrap());

        resultView = textView("", 20, true);
        resultView.setVisibility(View.GONE);
        LinearLayout.LayoutParams resultParams = matchWrap();
        resultParams.topMargin = dp(10);
        panel.addView(resultView, resultParams);

        nameInput = new EditText(this);
        nameInput.setHint("Name if not found");
        nameInput.setTextSize(18);
        nameInput.setTextColor(Color.rgb(31, 52, 38));
        nameInput.setHintTextColor(Color.rgb(93, 112, 99));
        nameInput.setBackgroundTintList(ColorStateList.valueOf(Color.rgb(73, 116, 86)));
        nameInput.setSingleLine(true);
        nameInput.setVisibility(View.GONE);
        nameInput.setMinimumHeight(dp(54));
        LinearLayout.LayoutParams inputParams = matchWrap();
        inputParams.topMargin = dp(10);
        panel.addView(nameInput, inputParams);

        submitButton = new Button(this);
        submitButton.setText("Submit");
        submitButton.setTextSize(18);
        submitButton.setAllCaps(false);
        submitButton.setEnabled(false);
        submitButton.setVisibility(View.GONE);
        submitButton.setOnClickListener(view -> requestSubmit());
        LinearLayout.LayoutParams submitParams = matchWrap();
        submitParams.topMargin = dp(10);
        submitParams.height = dp(56);
        panel.addView(submitButton, submitParams);

        FrameLayout.LayoutParams panelParams = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        root.addView(panel, panelParams);

        ViewCompat.setOnApplyWindowInsetsListener(root, (view, windowInsets) -> {
            Insets systemBars = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars());
            Insets keyboard = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            panel.setPadding(dp(18), dp(16), dp(18), dp(20));
            panelParams.bottomMargin = Math.max(systemBars.bottom, keyboard.bottom);
            closeParams.topMargin = systemBars.top + dp(12);
            torchParams.topMargin = systemBars.top + dp(12);
            panel.setLayoutParams(panelParams);
            closeButton.setLayoutParams(closeParams);
            torchButton.setLayoutParams(torchParams);
            return windowInsets;
        });
        setContentView(root);
        ViewCompat.requestApplyInsets(root);

        bindPreview(previewView);
    }

    private void bindPreview(PreviewView previewView) {
        previewView.setTag("ocr-preview");
    }

    private void startCamera() {
        PreviewView previewView = findPreviewView((ViewGroup) findViewById(android.R.id.content));
        if (previewView == null) {
            showFatalError("Camera preview could not be created.");
            return;
        }

        ListenableFuture<ProcessCameraProvider> providerFuture = ProcessCameraProvider.getInstance(this);
        providerFuture.addListener(() -> {
            try {
                cameraProvider = providerFuture.get();
                Preview preview = new Preview.Builder().build();
                preview.setSurfaceProvider(previewView.getSurfaceProvider());

                ImageAnalysis analysis = new ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build();
                analysis.setAnalyzer(cameraExecutor, this::analyzeFrame);

                cameraProvider.unbindAll();
                camera = cameraProvider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis);
                statusView.setText("Place the ITS number inside the box");
            } catch (Exception error) {
                showFatalError("Camera could not start: " + error.getMessage());
            }
        }, ContextCompat.getMainExecutor(this));
    }

    private PreviewView findPreviewView(ViewGroup parent) {
        for (int index = 0; index < parent.getChildCount(); index++) {
            View child = parent.getChildAt(index);
            if (child instanceof PreviewView) return (PreviewView) child;
            if (child instanceof ViewGroup) {
                PreviewView nested = findPreviewView((ViewGroup) child);
                if (nested != null) return nested;
            }
        }
        return null;
    }

    private void analyzeFrame(@NonNull ImageProxy imageProxy) {
        if (analysisPaused || analyzing || imageProxy.getImage() == null) {
            imageProxy.close();
            return;
        }

        analyzing = true;
        int rotation = imageProxy.getImageInfo().getRotationDegrees();
        int imageWidth = rotation % 180 == 0 ? imageProxy.getWidth() : imageProxy.getHeight();
        int imageHeight = rotation % 180 == 0 ? imageProxy.getHeight() : imageProxy.getWidth();
        InputImage image = InputImage.fromMediaImage(imageProxy.getImage(), rotation);
        recognizer.process(image)
            .addOnSuccessListener(text -> processRecognizedText(text, imageWidth, imageHeight))
            .addOnFailureListener(error -> ItsOcrScannerPlugin.emitError("OCR failed: " + error.getMessage()))
            .addOnCompleteListener(task -> {
                analyzing = false;
                imageProxy.close();
            });
    }

    private void processRecognizedText(Text text, int imageWidth, int imageHeight) {
        Set<String> candidates = new LinkedHashSet<>();
        for (Text.TextBlock block : text.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                Rect bounds = line.getBoundingBox();
                if (bounds != null && insideGuide(bounds, imageWidth, imageHeight)) {
                    extractCandidates(line.getText(), candidates);
                    for (Text.Element element : line.getElements()) {
                        extractCandidates(element.getText(), candidates);
                    }
                }
            }
        }

        if (!suppressedIts.isEmpty()) {
            if (candidates.contains(suppressedIts)) {
                candidates.remove(suppressedIts);
                suppressedAbsentFrames = 0;
            } else if (++suppressedAbsentFrames >= 3) {
                suppressedIts = "";
                suppressedAbsentFrames = 0;
            }
        }

        updateConsensus(candidates);
    }

    private boolean insideGuide(Rect bounds, int imageWidth, int imageHeight) {
        float centerX = bounds.exactCenterX() / Math.max(imageWidth, 1);
        float centerY = bounds.exactCenterY() / Math.max(imageHeight, 1);
        return centerX >= 0.08f && centerX <= 0.92f && centerY >= 0.14f && centerY <= 0.48f;
    }

    private void extractCandidates(String rawText, Set<String> candidates) {
        candidates.addAll(ItsOcrConsensus.extractCandidates(rawText));
    }

    private void updateConsensus(Set<String> candidates) {
        if (candidates.isEmpty()) {
            consensus.update(candidates);
            runOnUiThread(() -> statusView.setText("Place the ITS number inside the box"));
            return;
        }

        ItsOcrConsensus.Decision decision = consensus.update(candidates);
        runOnUiThread(() -> statusView.setText("Comparing scan " + Math.min(decision.bestCount, 3) + " of 3"));

        if (!decision.confirmedIts.isEmpty()) {
            confirmNumber(decision.confirmedIts);
            return;
        }

        if (!decision.choices.isEmpty()) showCandidateChoices(decision.choices);
    }

    private void showCandidateChoices(List<String> candidates) {
        analysisPaused = true;
        runOnUiThread(() -> {
            statusView.setText("Select the ITS number");
            choiceContainer.removeAllViews();
            choiceContainer.setVisibility(View.VISIBLE);
            for (String candidate : candidates) {
                Button choice = new Button(this);
                choice.setText(candidate);
                choice.setTextSize(18);
                choice.setAllCaps(false);
                choice.setOnClickListener(view -> confirmNumber(candidate));
                choiceContainer.addView(choice, matchWrap());
            }
        });
    }

    private void confirmNumber(String itsnumber) {
        analysisPaused = true;
        currentIts = itsnumber;
        consensus.clear();
        runOnUiThread(() -> {
            choiceContainer.setVisibility(View.GONE);
            resultView.setVisibility(View.VISIBLE);
            resultView.setText("ITS " + itsnumber);
            nameInput.setVisibility(View.GONE);
            submitButton.setVisibility(View.GONE);
            submitButton.setEnabled(false);
            statusView.setText("Searching records...");
        });
        ItsOcrScannerPlugin.emitNumberConfirmed(itsnumber);
    }

    void showLookupResult(String itsnumber, String name) {
        if (!itsnumber.equals(currentIts)) return;
        String normalizedName = name == null ? "" : name.trim();
        resultView.setText(normalizedName.isEmpty() ? "ITS " + itsnumber + " - Name not found" : "ITS " + itsnumber + " - " + normalizedName);
        nameInput.setText(normalizedName);
        nameInput.setVisibility(normalizedName.isEmpty() ? View.VISIBLE : View.GONE);
        submitButton.setVisibility(View.VISIBLE);
        submitButton.setEnabled(true);
        statusView.setText("Confirm and submit");
    }

    private void requestSubmit() {
        if (currentIts.isEmpty()) return;
        submitButton.setEnabled(false);
        statusView.setText("Submitting...");
        ItsOcrScannerPlugin.emitSubmitRequested(currentIts, nameInput.getText().toString().trim());
    }

    void showSubmissionResult(boolean success, String message) {
        statusView.setText(message);
        if (!success) {
            submitButton.setEnabled(true);
            return;
        }
        String completedIts = currentIts;
        handler.postDelayed(() -> resetForNextScan(completedIts), 700);
    }

    private void resetForNextScan(String completedIts) {
        suppressedIts = completedIts;
        suppressedAbsentFrames = 0;
        currentIts = "";
        consensus.clear();
        choiceContainer.removeAllViews();
        choiceContainer.setVisibility(View.GONE);
        resultView.setVisibility(View.GONE);
        nameInput.setText("");
        nameInput.setVisibility(View.GONE);
        submitButton.setVisibility(View.GONE);
        submitButton.setEnabled(false);
        statusView.setText("Place the next ITS number inside the box");
        analysisPaused = false;
    }

    private void toggleTorch() {
        if (camera == null || !camera.getCameraInfo().hasFlashUnit()) {
            statusView.setText("Torch is not available on this device");
            return;
        }
        torchEnabled = !torchEnabled;
        camera.getCameraControl().enableTorch(torchEnabled);
        torchButton.setText(torchEnabled ? "Torch off" : "Torch");
    }

    private void showFatalError(String message) {
        runOnUiThread(() -> statusView.setText(message));
        ItsOcrScannerPlugin.emitError(message);
    }

    private Button compactButton(String text) {
        Button button = new Button(this);
        button.setText(text);
        button.setTextSize(16);
        button.setAllCaps(false);
        button.setTextColor(Color.WHITE);
        button.setBackgroundColor(Color.argb(190, 20, 38, 26));
        return button;
    }

    private TextView textView(String text, int size, boolean bold) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(Color.rgb(31, 52, 38));
        if (bold) view.setTypeface(view.getTypeface(), android.graphics.Typeface.BOLD);
        return view;
    }

    private LinearLayout.LayoutParams matchWrap() {
        return new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onDestroy() {
        analysisPaused = true;
        handler.removeCallbacksAndMessages(null);
        if (cameraProvider != null) cameraProvider.unbindAll();
        if (cameraExecutor != null) cameraExecutor.shutdownNow();
        recognizer.close();
        activeInstance.clear();
        ItsOcrScannerPlugin.emitClosed();
        super.onDestroy();
    }

    private static class GuideOverlay extends View {
        private final Paint shade = new Paint();
        private final Paint border = new Paint();

        GuideOverlay(android.content.Context context) {
            super(context);
            shade.setColor(Color.argb(105, 0, 0, 0));
            border.setColor(Color.rgb(164, 224, 181));
            border.setStyle(Paint.Style.STROKE);
            border.setStrokeWidth(5f);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float left = getWidth() * 0.08f;
            float right = getWidth() * 0.92f;
            float top = getHeight() * 0.14f;
            float bottom = getHeight() * 0.48f;
            RectF guide = new RectF(left, top, right, bottom);
            canvas.drawRect(0, 0, getWidth(), top, shade);
            canvas.drawRect(0, bottom, getWidth(), getHeight(), shade);
            canvas.drawRect(0, top, left, bottom, shade);
            canvas.drawRect(right, top, getWidth(), bottom, shade);
            canvas.drawRoundRect(guide, 18f, 18f, border);
        }
    }
}
