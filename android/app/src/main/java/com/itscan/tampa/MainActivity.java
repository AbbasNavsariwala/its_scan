package com.itscan.tampa;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ItsOcrScannerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
