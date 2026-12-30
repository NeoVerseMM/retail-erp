import CoreBluetooth
import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private var privacyOverlayView: UIView?
  private var bluetoothPrinterChannel: FlutterMethodChannel?
  private let bluetoothPrinterBridge = BleThermalPrinterBridge()

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleWillResignActive),
      name: UIApplication.willResignActiveNotification,
      object: nil
    )
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleDidBecomeActive),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  override func applicationWillResignActive(_ application: UIApplication) {
    showPrivacyOverlay()
    super.applicationWillResignActive(application)
  }

  override func applicationDidBecomeActive(_ application: UIApplication) {
    super.applicationDidBecomeActive(application)
    hidePrivacyOverlay()
  }

  @objc private func handleWillResignActive() {
    showPrivacyOverlay()
  }

  @objc private func handleDidBecomeActive() {
    hidePrivacyOverlay()
  }

  private func activeKeyWindow() -> UIWindow? {
    if #available(iOS 13.0, *) {
      let windowScenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      if let keyWindow = windowScenes.flatMap({ $0.windows }).first(where: { $0.isKeyWindow }) {
        return keyWindow
      }
      if let firstWindow = windowScenes.flatMap({ $0.windows }).first {
        return firstWindow
      }
    }
    return self.window
  }

  private func showPrivacyOverlay() {
    guard privacyOverlayView == nil, let targetWindow = activeKeyWindow() else {
      return
    }
    let blurEffect: UIBlurEffect
    if #available(iOS 13.0, *) {
      blurEffect = UIBlurEffect(style: .systemChromeMaterial)
    } else {
      blurEffect = UIBlurEffect(style: .regular)
    }
    let overlay = UIVisualEffectView(effect: blurEffect)
    overlay.frame = targetWindow.bounds
    overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    overlay.isUserInteractionEnabled = false
    targetWindow.addSubview(overlay)
    privacyOverlayView = overlay
  }

  private func hidePrivacyOverlay() {
    privacyOverlayView?.removeFromSuperview()
    privacyOverlayView = nil
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    let channel = FlutterMethodChannel(
      name: BleThermalPrinterBridge.channelName,
      binaryMessenger: engineBridge.applicationRegistrar.messenger()
    )
    channel.setMethodCallHandler { [weak self] call, result in
      self?.bluetoothPrinterBridge.handle(call: call, result: result)
    }
    bluetoothPrinterChannel = channel
  }
}

/// CoreBluetooth (BLE) ESC/POS thermal receipt printer bridge running on a
/// dedicated background queue so discovery and chunked GATT writes never block
/// the iOS main thread.
private final class BleThermalPrinterBridge: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
  static let channelName = "com.duwunstar.velapos/bluetooth_printer"

  /// Common BLE serial/printer GATT service UUIDs used by 58mm/80mm ESC/POS
  /// thermal printers (Xprinter, Rongta, Munbyn, Star, Epson, Nordic UART).
  private static let knownServiceUUIDs: [CBUUID] = [
    CBUUID(string: "18F0"),
    CBUUID(string: "FF00"),
    CBUUID(string: "E7810A71-73AE-499D-8C15-FAA9AEF0C3F2"),
    CBUUID(string: "49535343-FE7D-4AE5-8FA9-9FAFD205E455"),
    CBUUID(string: "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"),
    CBUUID(string: "AE30"),
    CBUUID(string: "FFF0"),
  ]

  /// Preferred writable GATT characteristic UUIDs for ESC/POS serial streams.
  private static let preferredCharacteristicUUIDs: Set<CBUUID> = [
    CBUUID(string: "2AF1"),
    CBUUID(string: "FF02"),
    CBUUID(string: "BEF8D6C9-9C21-4C9E-B632-BD58C1009F9F"),
    CBUUID(string: "49535343-8841-43F4-A8D4-ECBE34729BB3"),
    CBUUID(string: "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"),
    CBUUID(string: "AE01"),
  ]

  private static let stateReadyTimeoutSeconds: TimeInterval = 3.0
  private static let scanDurationSeconds: TimeInterval = 2.5
  private static let printTimeoutSeconds: TimeInterval = 15.0
  private static let maxChunkLength = 180
  private static let minChunkLength = 20

  private final class PrintJob {
    let peripheral: CBPeripheral
    let data: Data
    let result: FlutterResult
    var timeoutWorkItem: DispatchWorkItem?
    var pendingServiceDiscoveries: Int = 0
    var candidateCharacteristic: CBCharacteristic?
    var writeCharacteristic: CBCharacteristic?
    var writeType: CBCharacteristicWriteType = .withResponse
    var chunkSize: Int = BleThermalPrinterBridge.minChunkLength
    var writeOffset: Int = 0
    var isWriting: Bool = false

    init(peripheral: CBPeripheral, data: Data, result: @escaping FlutterResult) {
      self.peripheral = peripheral
      self.data = data
      self.result = result
    }
  }

  private let bleQueue = DispatchQueue(
    label: "com.duwunstar.velapos.ble_printer",
    qos: .userInitiated
  )
  private var centralManager: CBCentralManager?
  private var stateWaiters: [(CBManagerState) -> Void] = []
  private var stateWaitTimeout: DispatchWorkItem?

  private var discoveredPeripherals: [UUID: CBPeripheral] = [:]
  private var advertisedNames: [UUID: String] = [:]
  private var writableCharacteristics: [UUID: CBCharacteristic] = [:]
  private var nonPrinterPeripheralIds: Set<UUID> = []

  private var pendingDiscoveryResults: [FlutterResult] = []
  private var scanCandidateIds: Set<UUID> = []
  private var scanTimeoutWorkItem: DispatchWorkItem?

  private var activePrintJob: PrintJob?

  func handle(call: FlutterMethodCall, result: @escaping FlutterResult) {
    switch call.method {
    case "listPairedDevices":
      bleQueue.async { [weak self] in
        self?.handleListPairedDevices(result: result)
      }
    case "printBytes":
      let args = call.arguments as? [String: Any]
      let address = (args?["address"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
      let typedData = args?["bytes"] as? FlutterStandardTypedData
      bleQueue.async { [weak self] in
        self?.handlePrintBytes(address: address, data: typedData?.data, result: result)
      }
    default:
      DispatchQueue.main.async {
        result(FlutterMethodNotImplemented)
      }
    }
  }

  // MARK: - Bluetooth Readiness

  private func ensureCentralManager() -> CBCentralManager {
    if let existing = centralManager {
      return existing
    }
    let manager = CBCentralManager(
      delegate: self,
      queue: bleQueue,
      options: [CBCentralManagerOptionShowPowerAlertKey: false]
    )
    centralManager = manager
    return manager
  }

  private enum BluetoothReadyResult {
    case ready(CBCentralManager)
    case error(FlutterError)
  }

  private func withBluetoothReady(
    _ completion: @escaping (BluetoothReadyResult) -> Void
  ) {
    let central = ensureCentralManager()
    let state = central.state
    if state == .poweredOn {
      completion(.ready(central))
      return
    }
    if state == .unknown || state == .resetting {
      stateWaiters.append { [weak self] resolvedState in
        guard let self = self, let manager = self.centralManager else {
          completion(
            .error(
              FlutterError(
                code: "BLUETOOTH_UNAVAILABLE",
                message: "Bluetooth adapter is not available.",
                details: nil
              )
            )
          )
          return
        }
        if resolvedState == .poweredOn {
          completion(.ready(manager))
        } else {
          completion(.error(self.errorForState(resolvedState)))
        }
      }
      if stateWaitTimeout == nil {
        let workItem = DispatchWorkItem { [weak self] in
          guard let self = self else { return }
          self.stateWaitTimeout = nil
          let currentState = self.centralManager?.state ?? .unknown
          let waiters = self.stateWaiters
          self.stateWaiters.removeAll()
          for waiter in waiters {
            waiter(currentState)
          }
        }
        stateWaitTimeout = workItem
        bleQueue.asyncAfter(
          deadline: .now() + Self.stateReadyTimeoutSeconds,
          execute: workItem
        )
      }
      return
    }
    completion(.error(errorForState(state)))
  }

  private func errorForState(_ state: CBManagerState) -> FlutterError {
    switch state {
    case .unauthorized:
      return FlutterError(
        code: "BLUETOOTH_PERMISSION_DENIED",
        message: "Bluetooth permission is required to connect to thermal printers. Enable it in iOS Settings.",
        details: nil
      )
    case .poweredOff:
      return FlutterError(
        code: "BLUETOOTH_OFF",
        message: "Bluetooth is turned off. Enable Bluetooth in iOS Settings.",
        details: nil
      )
    case .unsupported:
      return FlutterError(
        code: "BLUETOOTH_UNAVAILABLE",
        message: "Bluetooth Low Energy is not supported on this device.",
        details: nil
      )
    default:
      return FlutterError(
        code: "BLUETOOTH_UNAVAILABLE",
        message: "Bluetooth adapter is not ready. Please try again.",
        details: nil
      )
    }
  }

  // MARK: - Device Discovery

  private func handleListPairedDevices(result: @escaping FlutterResult) {
    pendingDiscoveryResults.append(result)
    if pendingDiscoveryResults.count > 1 {
      // Piggyback on the active discovery scan.
      return
    }

    withBluetoothReady { [weak self] readyResult in
      guard let self = self else { return }
      switch readyResult {
      case .error(let error):
        self.finishDiscovery(with: error)
      case .ready(let central):
        self.startDeviceDiscovery(using: central)
      }
    }
  }

  private func startDeviceDiscovery(using central: CBCentralManager) {
    scanCandidateIds.removeAll()

    // Collect currently connected BLE peripherals exposing known thermal printer services.
    let connected = central.retrieveConnectedPeripherals(withServices: Self.knownServiceUUIDs)
    for peripheral in connected {
      discoveredPeripherals[peripheral.identifier] = peripheral
      scanCandidateIds.insert(peripheral.identifier)
    }

    // Include peripherals already verified to expose a writable printer characteristic.
    for (id, peripheral) in discoveredPeripherals where writableCharacteristics[id] != nil {
      scanCandidateIds.insert(peripheral.identifier)
    }

    central.scanForPeripherals(
      withServices: nil,
      options: [CBCentralManagerScanOptionAllowDuplicatesKey: false]
    )

    scanTimeoutWorkItem?.cancel()
    let workItem = DispatchWorkItem { [weak self] in
      guard let self = self else { return }
      self.scanTimeoutWorkItem = nil
      self.centralManager?.stopScan()
      self.finishDiscovery(with: self.buildDiscoveredDevicePayload())
    }
    scanTimeoutWorkItem = workItem
    bleQueue.asyncAfter(deadline: .now() + Self.scanDurationSeconds, execute: workItem)
  }

  private func buildDiscoveredDevicePayload() -> [[String: Any]] {
    var items: [[String: Any]] = []
    for id in scanCandidateIds {
      guard let peripheral = discoveredPeripherals[id] else { continue }
      if nonPrinterPeripheralIds.contains(id) && writableCharacteristics[id] == nil {
        continue
      }
      // If GATT services are already discovered on a connected peripheral, ensure
      // at least one writable characteristic exists.
      if let services = peripheral.services, !services.isEmpty, writableCharacteristics[id] == nil {
        if let found = findWritableCharacteristic(in: services) {
          writableCharacteristics[id] = found
        } else if services.allSatisfy({ $0.characteristics != nil }) {
          nonPrinterPeripheralIds.insert(id)
          continue
        }
      }

      let name = displayName(for: peripheral)
      items.append([
        "name": name,
        "address": id.uuidString,
        "isConnected": peripheral.state == .connected,
      ])
    }

    items.sort { lhs, rhs in
      let lhsConnected = (lhs["isConnected"] as? Bool) ?? false
      let rhsConnected = (rhs["isConnected"] as? Bool) ?? false
      if lhsConnected != rhsConnected {
        return lhsConnected
      }
      let lhsName = (lhs["name"] as? String) ?? ""
      let rhsName = (rhs["name"] as? String) ?? ""
      return lhsName.localizedCaseInsensitiveCompare(rhsName) == .orderedAscending
    }
    return items
  }

  private func finishDiscovery(with payload: Any) {
    let callbacks = pendingDiscoveryResults
    pendingDiscoveryResults.removeAll()
    DispatchQueue.main.async {
      for callback in callbacks {
        callback(payload)
      }
    }
  }

  // MARK: - Chunked ESC/POS Printing

  private func handlePrintBytes(
    address: String?,
    data: Data?,
    result: @escaping FlutterResult
  ) {
    guard let address = address, !address.isEmpty, let uuid = UUID(uuidString: address) else {
      DispatchQueue.main.async {
        result(
          FlutterError(
            code: "INVALID_ARGUMENT",
            message: "A valid Bluetooth printer identifier is required.",
            details: nil
          )
        )
      }
      return
    }

    guard let data = data, !data.isEmpty else {
      DispatchQueue.main.async {
        result(
          FlutterError(
            code: "INVALID_ARGUMENT",
            message: "Print payload cannot be empty.",
            details: nil
          )
        )
      }
      return
    }

    if activePrintJob != nil {
      DispatchQueue.main.async {
        result(
          FlutterError(
            code: "PRINTER_BUSY",
            message: "Bluetooth printer is currently busy with another print job.",
            details: nil
          )
        )
      }
      return
    }

    withBluetoothReady { [weak self] readyResult in
      guard let self = self else { return }
      switch readyResult {
      case .error(let error):
        DispatchQueue.main.async {
          result(error)
        }
      case .ready(let central):
        let peripheral =
          self.discoveredPeripherals[uuid]
          ?? central.retrievePeripherals(withIdentifiers: [uuid]).first
        guard let targetPeripheral = peripheral else {
          DispatchQueue.main.async {
            result(
              FlutterError(
                code: "DEVICE_NOT_FOUND",
                message: "Bluetooth printer not found. Scan for printers and try again.",
                details: nil
              )
            )
          }
          return
        }

        self.discoveredPeripherals[uuid] = targetPeripheral
        targetPeripheral.delegate = self

        let job = PrintJob(peripheral: targetPeripheral, data: data, result: result)
        let timeoutWorkItem = DispatchWorkItem { [weak self] in
          guard let self = self, self.activePrintJob === job else { return }
          self.centralManager?.cancelPeripheralConnection(job.peripheral)
          self.finishActivePrintJob(
            with: FlutterError(
              code: "CONNECTION_FAILED",
              message: "Timed out while sending receipt to Bluetooth printer.",
              details: nil
            )
          )
        }
        job.timeoutWorkItem = timeoutWorkItem
        self.activePrintJob = job
        self.bleQueue.asyncAfter(
          deadline: .now() + Self.printTimeoutSeconds,
          execute: timeoutWorkItem
        )

        if targetPeripheral.state == .connected {
          self.beginServiceDiscoveryOrWrite(for: job)
        } else {
          central.connect(targetPeripheral, options: nil)
        }
      }
    }
  }

  private func beginServiceDiscoveryOrWrite(for job: PrintJob) {
    let peripheral = job.peripheral
    if let cached = writableCharacteristics[peripheral.identifier],
      let services = peripheral.services,
      services.contains(where: { $0.characteristics?.contains(cached) == true })
    {
      startChunkedWrite(for: job, characteristic: cached)
      return
    }
    writableCharacteristics.removeValue(forKey: peripheral.identifier)
    job.candidateCharacteristic = nil
    job.pendingServiceDiscoveries = 0
    peripheral.discoverServices(nil)
  }

  private func startChunkedWrite(for job: PrintJob, characteristic: CBCharacteristic) {
    guard !job.isWriting else { return }
    let writeType: CBCharacteristicWriteType =
      characteristic.properties.contains(.writeWithoutResponse)
      ? .withoutResponse
      : .withResponse
    let negotiated = job.peripheral.maximumWriteValueLength(for: writeType)
    job.writeCharacteristic = characteristic
    job.writeType = writeType
    job.chunkSize = max(Self.minChunkLength, min(Self.maxChunkLength, negotiated))
    job.writeOffset = 0
    job.isWriting = true
    pumpNextWriteChunk(for: job)
  }

  private func pumpNextWriteChunk(for job: PrintJob) {
    guard activePrintJob === job, let characteristic = job.writeCharacteristic else {
      return
    }

    if job.writeOffset >= job.data.count {
      completePrintSuccess(for: job)
      return
    }

    if job.writeType == .withoutResponse {
      while job.writeOffset < job.data.count && job.peripheral.canSendWriteWithoutResponse {
        let end = min(job.writeOffset + job.chunkSize, job.data.count)
        let chunk = job.data.subdata(in: job.writeOffset..<end)
        job.writeOffset = end
        job.peripheral.writeValue(chunk, for: characteristic, type: .withoutResponse)
      }
      if job.writeOffset >= job.data.count {
        // Brief radio drain before signalling completion.
        bleQueue.asyncAfter(deadline: .now() + .milliseconds(80)) { [weak self] in
          guard let self = self, self.activePrintJob === job else { return }
          self.completePrintSuccess(for: job)
        }
      }
      return
    }

    let end = min(job.writeOffset + job.chunkSize, job.data.count)
    let chunk = job.data.subdata(in: job.writeOffset..<end)
    job.writeOffset = end
    job.peripheral.writeValue(chunk, for: characteristic, type: .withResponse)
  }

  private func completePrintSuccess(for job: PrintJob) {
    let label = displayName(for: job.peripheral)
    finishActivePrintJob(with: [
      "ok": true,
      "message": "Printed \(job.data.count) bytes to \(label).",
    ])
  }

  private func finishActivePrintJob(with payload: Any) {
    guard let job = activePrintJob else { return }
    activePrintJob = nil
    job.timeoutWorkItem?.cancel()
    job.timeoutWorkItem = nil
    DispatchQueue.main.async {
      job.result(payload)
    }
  }

  private func findWritableCharacteristic(in services: [CBService]) -> CBCharacteristic? {
    var fallback: CBCharacteristic?
    for service in services {
      for characteristic in service.characteristics ?? [] {
        let props = characteristic.properties
        let isWritable = props.contains(.write) || props.contains(.writeWithoutResponse)
        guard isWritable else { continue }
        if Self.preferredCharacteristicUUIDs.contains(characteristic.uuid) {
          return characteristic
        }
        if fallback == nil {
          fallback = characteristic
        }
      }
    }
    return fallback
  }

  private func displayName(for peripheral: CBPeripheral) -> String {
    if let name = peripheral.name?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty {
      return name
    }
    if let advName = advertisedNames[peripheral.identifier], !advName.isEmpty {
      return advName
    }
    return peripheral.identifier.uuidString
  }

  // MARK: - CBCentralManagerDelegate

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    let state = central.state
    if state != .unknown && state != .resetting {
      stateWaitTimeout?.cancel()
      stateWaitTimeout = nil
      let waiters = stateWaiters
      stateWaiters.removeAll()
      for waiter in waiters {
        waiter(state)
      }
    }

    if state != .poweredOn {
      if !pendingDiscoveryResults.isEmpty {
        scanTimeoutWorkItem?.cancel()
        scanTimeoutWorkItem = nil
        finishDiscovery(with: errorForState(state))
      }
      if activePrintJob != nil {
        finishActivePrintJob(with: errorForState(state))
      }
    }
  }

  func centralManager(
    _ central: CBCentralManager,
    didDiscover peripheral: CBPeripheral,
    advertisementData: [String: Any],
    rssi RSSI: NSNumber
  ) {
    let advLocalName = (advertisementData[CBAdvertisementDataLocalNameKey] as? String)?
      .trimmingCharacters(in: .whitespacesAndNewlines)
    let peripheralName = peripheral.name?.trimmingCharacters(in: .whitespacesAndNewlines)
    let advertisedServices = (advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID]) ?? []
    let advertisesKnownPrinterService = advertisedServices.contains { Self.knownServiceUUIDs.contains($0) }

    let hasUsableName =
      (peripheralName?.isEmpty == false) || (advLocalName?.isEmpty == false)
    guard hasUsableName || advertisesKnownPrinterService else {
      return
    }

    discoveredPeripherals[peripheral.identifier] = peripheral
    if let advLocalName = advLocalName, !advLocalName.isEmpty {
      advertisedNames[peripheral.identifier] = advLocalName
    }
    scanCandidateIds.insert(peripheral.identifier)
  }

  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    guard let job = activePrintJob, job.peripheral.identifier == peripheral.identifier else {
      return
    }
    beginServiceDiscoveryOrWrite(for: job)
  }

  func centralManager(
    _ central: CBCentralManager,
    didFailToConnect peripheral: CBPeripheral,
    error: Error?
  ) {
    guard let job = activePrintJob, job.peripheral.identifier == peripheral.identifier else {
      return
    }
    let detail = error?.localizedDescription ?? "Connection refused"
    finishActivePrintJob(
      with: FlutterError(
        code: "CONNECTION_FAILED",
        message: "Could not connect to Bluetooth printer: \(detail)",
        details: nil
      )
    )
  }

  func centralManager(
    _ central: CBCentralManager,
    didDisconnectPeripheral peripheral: CBPeripheral,
    error: Error?
  ) {
    writableCharacteristics.removeValue(forKey: peripheral.identifier)
    guard let job = activePrintJob, job.peripheral.identifier == peripheral.identifier else {
      return
    }
    finishActivePrintJob(
      with: FlutterError(
        code: "CONNECTION_FAILED",
        message: "Bluetooth printer disconnected before printing completed.",
        details: nil
      )
    )
  }

  // MARK: - CBPeripheralDelegate

  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    guard let job = activePrintJob, job.peripheral.identifier == peripheral.identifier else {
      return
    }
    if let error = error {
      finishActivePrintJob(
        with: FlutterError(
          code: "CONNECTION_FAILED",
          message: "Failed to inspect Bluetooth printer services: \(error.localizedDescription)",
          details: nil
        )
      )
      return
    }

    let services = peripheral.services ?? []
    guard !services.isEmpty else {
      nonPrinterPeripheralIds.insert(peripheral.identifier)
      finishActivePrintJob(
        with: FlutterError(
          code: "CHARACTERISTIC_NOT_FOUND",
          message: "Connected Bluetooth device does not expose any thermal printer GATT services.",
          details: nil
        )
      )
      return
    }

    let orderedServices = services.sorted { lhs, rhs in
      let lhsKnown = Self.knownServiceUUIDs.contains(lhs.uuid)
      let rhsKnown = Self.knownServiceUUIDs.contains(rhs.uuid)
      return lhsKnown && !rhsKnown
    }
    job.pendingServiceDiscoveries = orderedServices.count
    for service in orderedServices {
      peripheral.discoverCharacteristics(nil, for: service)
    }
  }

  func peripheral(
    _ peripheral: CBPeripheral,
    didDiscoverCharacteristicsFor service: CBService,
    error: Error?
  ) {
    guard let job = activePrintJob, job.peripheral.identifier == peripheral.identifier else {
      return
    }
    if job.isWriting {
      return
    }

    job.pendingServiceDiscoveries = max(0, job.pendingServiceDiscoveries - 1)

    if error == nil {
      for characteristic in service.characteristics ?? [] {
        let props = characteristic.properties
        guard props.contains(.write) || props.contains(.writeWithoutResponse) else {
          continue
        }
        if Self.preferredCharacteristicUUIDs.contains(characteristic.uuid) {
          writableCharacteristics[peripheral.identifier] = characteristic
          nonPrinterPeripheralIds.remove(peripheral.identifier)
          startChunkedWrite(for: job, characteristic: characteristic)
          return
        }
        if job.candidateCharacteristic == nil {
          job.candidateCharacteristic = characteristic
        }
      }
    }

    if job.pendingServiceDiscoveries == 0 {
      if let candidate = job.candidateCharacteristic {
        writableCharacteristics[peripheral.identifier] = candidate
        nonPrinterPeripheralIds.remove(peripheral.identifier)
        startChunkedWrite(for: job, characteristic: candidate)
      } else {
        nonPrinterPeripheralIds.insert(peripheral.identifier)
        finishActivePrintJob(
          with: FlutterError(
            code: "CHARACTERISTIC_NOT_FOUND",
            message: "Connected Bluetooth device does not expose a writable GATT printer characteristic.",
            details: nil
          )
        )
      }
    }
  }

  func peripheral(
    _ peripheral: CBPeripheral,
    didWriteValueFor characteristic: CBCharacteristic,
    error: Error?
  ) {
    guard let job = activePrintJob, job.peripheral.identifier == peripheral.identifier else {
      return
    }
    if let error = error {
      finishActivePrintJob(
        with: FlutterError(
          code: "WRITE_FAILED",
          message: "Failed writing receipt bytes to Bluetooth printer: \(error.localizedDescription)",
          details: nil
        )
      )
      return
    }
    pumpNextWriteChunk(for: job)
  }

  func peripheralIsReady(toSendWriteWithoutResponse peripheral: CBPeripheral) {
    guard let job = activePrintJob, job.peripheral.identifier == peripheral.identifier else {
      return
    }
    pumpNextWriteChunk(for: job)
  }
}
