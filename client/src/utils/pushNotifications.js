import { notificationAPI } from '../services/api';

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeToWebPush(preferences) {
  if (!isPushSupported()) {
    throw new Error('Push notifications are not supported by this browser.');
  }

  const permission = await window.Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was declined in your browser settings.');
  }

  const keyRes = await notificationAPI.getVapidPublicKey();
  const publicKey = keyRes.data?.publicKey;
  if (!publicKey) {
    throw new Error('Push notifications are not enabled on the server.');
  }

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const res = await notificationAPI.subscribePush({
    subscription: subscription.toJSON(),
    preferences,
  });
  return res.data;
}

export async function unsubscribeFromWebPush() {
  if (!isPushSupported()) return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    await notificationAPI.unsubscribePush({ endpoint: subscription.endpoint }).catch(() => {});
    await subscription.unsubscribe().catch(() => {});
  } else {
    await notificationAPI.unsubscribePush({}).catch(() => {});
  }
}
