package example;

import java.io.InputStream;
import java.io.OutputStream;

public final class Handler {
    public void handleRequest(InputStream ignored, OutputStream unused) {
        System.out.println("Simple Lambda - Deployed va Code Pipeline and Event Bridge");
    }
}
