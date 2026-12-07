import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private var privacyOverlayView: UIView?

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
  }
}
