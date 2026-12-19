package com.anshinfotech.appshelf;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Custom plugins must be registered before super.onCreate().
        registerPlugin(AppShelfNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
