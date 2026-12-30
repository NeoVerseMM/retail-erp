package com.duwunstar.velapos

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.WindowManager
import androidx.core.app.ActivityCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class MainActivity : FlutterActivity() {
    companion object {
        private const val BLUETOOTH_PRINTER_CHANNEL = "com.duwunstar.velapos/bluetooth_printer"
        private const val REQUEST_BLUETOOTH_CONNECT = 4102
        private const val WRITE_CHUNK_SIZE_BYTES = 512
        private const val CHUNK_PACING_DELAY_MS = 10L
        private const val FINAL_DRAIN_DELAY_MS = 50L
        private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
    }

    private val printExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingBluetoothAction: (() -> Unit)? = null
    private var pendingBluetoothResult: MethodChannel.Result? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val isDebuggable = (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
        if (!isDebuggable) {
            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            BLUETOOTH_PRINTER_CHANNEL,
        ).setMethodCallHandler { call, result ->
            handleBluetoothPrinterCall(call, result)
        }
    }

    override fun onDestroy() {
        pendingBluetoothAction = null
        pendingBluetoothResult = null
        printExecutor.shutdownNow()
        super.onDestroy()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        if (requestCode == REQUEST_BLUETOOTH_CONNECT) {
            val action = pendingBluetoothAction
            val pendingResult = pendingBluetoothResult
            pendingBluetoothAction = null
            pendingBluetoothResult = null
            val granted =
                grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            if (granted && action != null) {
                action()
            } else {
                pendingResult?.error(
                    "BLUETOOTH_PERMISSION_DENIED",
                    "Bluetooth permission is required to connect to paired thermal printers.",
                    null,
                )
            }
            return
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    }

    private fun handleBluetoothPrinterCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "listPairedDevices" -> ensureBluetoothConnectPermission(result) {
                handleListPairedDevices(result)
            }
            "printBytes" -> ensureBluetoothConnectPermission(result) {
                handlePrintBytes(call, result)
            }
            else -> result.notImplemented()
        }
    }

    private fun ensureBluetoothConnectPermission(
        result: MethodChannel.Result,
        onGranted: () -> Unit,
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            onGranted()
            return
        }
        val granted =
            checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) ==
                PackageManager.PERMISSION_GRANTED
        if (granted) {
            onGranted()
            return
        }
        if (pendingBluetoothResult != null) {
            result.error(
                "BLUETOOTH_PERMISSION_PENDING",
                "A Bluetooth permission request is already in progress.",
                null,
            )
            return
        }
        pendingBluetoothAction = onGranted
        pendingBluetoothResult = result
        ActivityCompat.requestPermissions(
            this,
            arrayOf(Manifest.permission.BLUETOOTH_CONNECT),
            REQUEST_BLUETOOTH_CONNECT,
        )
    }

    private fun resolveBluetoothAdapter(result: MethodChannel.Result): BluetoothAdapter? {
        val bluetoothManager = getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val adapter = bluetoothManager?.adapter
        if (adapter == null) {
            result.error(
                "BLUETOOTH_UNAVAILABLE",
                "Bluetooth hardware is not available on this device.",
                null,
            )
            return null
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val granted =
                checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) ==
                    PackageManager.PERMISSION_GRANTED
            if (!granted) {
                result.error(
                    "BLUETOOTH_PERMISSION_DENIED",
                    "Bluetooth permission is required to connect to paired thermal printers.",
                    null,
                )
                return null
            }
        }

        if (!adapter.isEnabled) {
            result.error(
                "BLUETOOTH_OFF",
                "Bluetooth is turned off. Enable Bluetooth in device settings.",
                null,
            )
            return null
        }

        return adapter
    }

    @SuppressLint("MissingPermission")
    private fun handleListPairedDevices(result: MethodChannel.Result) {
        val adapter = resolveBluetoothAdapter(result) ?: return
        try {
            val devices =
                adapter.bondedDevices
                    .orEmpty()
                    .map { device ->
                        val label = device.name?.trim().takeUnless { it.isNullOrEmpty() }
                            ?: device.address
                        mapOf<String, Any>(
                            "name" to label,
                            "address" to device.address,
                            "isConnected" to false,
                        )
                    }
                    .sortedBy { (it["name"] as String).lowercase() }
            result.success(devices)
        } catch (err: SecurityException) {
            result.error(
                "BLUETOOTH_PERMISSION_DENIED",
                "Bluetooth connect permission was denied.",
                null,
            )
        } catch (err: Exception) {
            result.error(
                "BLUETOOTH_DISCOVERY_FAILED",
                "Could not list paired Bluetooth printers: ${err.message ?: err.javaClass.simpleName}",
                null,
            )
        }
    }

    @SuppressLint("MissingPermission")
    private fun handlePrintBytes(call: MethodCall, result: MethodChannel.Result) {
        val address = call.argument<String>("address")?.trim()
        val bytes = call.argument<ByteArray>("bytes")

        if (address.isNullOrEmpty()) {
            result.error(
                "INVALID_ARGUMENT",
                "Bluetooth printer address is required.",
                null,
            )
            return
        }
        if (bytes == null || bytes.isEmpty()) {
            result.error(
                "INVALID_ARGUMENT",
                "Print payload cannot be empty.",
                null,
            )
            return
        }

        val adapter = resolveBluetoothAdapter(result) ?: return

        val device =
            try {
                adapter.getRemoteDevice(address)
            } catch (err: IllegalArgumentException) {
                result.error(
                    "DEVICE_NOT_FOUND",
                    "Invalid Bluetooth printer address: $address",
                    null,
                )
                return
            }

        printExecutor.execute {
            var socket: BluetoothSocket? = null
            try {
                cancelDiscoveryIfPermitted(adapter)
                socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
                socket.connect()

                val outputStream = socket.outputStream
                var offset = 0
                while (offset < bytes.size) {
                    val chunkLength = minOf(WRITE_CHUNK_SIZE_BYTES, bytes.size - offset)
                    outputStream.write(bytes, offset, chunkLength)
                    outputStream.flush()
                    offset += chunkLength
                    if (offset < bytes.size) {
                        Thread.sleep(CHUNK_PACING_DELAY_MS)
                    }
                }
                Thread.sleep(FINAL_DRAIN_DELAY_MS)

                val label = device.name?.trim().takeUnless { it.isNullOrEmpty() } ?: address
                mainHandler.post {
                    result.success(
                        mapOf<String, Any>(
                            "ok" to true,
                            "message" to "Printed ${bytes.size} bytes to $label.",
                        ),
                    )
                }
            } catch (err: SecurityException) {
                mainHandler.post {
                    result.error(
                        "BLUETOOTH_PERMISSION_DENIED",
                        "Bluetooth connect permission was denied.",
                        null,
                    )
                }
            } catch (err: IOException) {
                mainHandler.post {
                    result.error(
                        "CONNECTION_FAILED",
                        "Could not print to Bluetooth printer: ${err.message ?: "I/O error"}",
                        null,
                    )
                }
            } catch (err: Exception) {
                mainHandler.post {
                    result.error(
                        "PRINT_FAILED",
                        "Bluetooth printer error: ${err.message ?: err.javaClass.simpleName}",
                        null,
                    )
                }
            } finally {
                try {
                    socket?.close()
                } catch (_: IOException) {
                    // Ignore close errors after print completion or failure.
                }
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun cancelDiscoveryIfPermitted(adapter: BluetoothAdapter) {
        val canCancelDiscovery =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) ==
                    PackageManager.PERMISSION_GRANTED
            } else {
                true
            }
        if (canCancelDiscovery) {
            try {
                if (adapter.isDiscovering) {
                    adapter.cancelDiscovery()
                }
            } catch (_: SecurityException) {
                // Proceed without cancelling discovery if scan permission is absent.
            }
        }
    }
}
