import { httpsCallable } from 'firebase/functions';
import { functions } from '../config/firebase';
import type { UserBalance } from '../types';
import type { PaidTier } from '../../functions/src/config/tiers';

async function call<Req, Res>(name: string, data?: Req): Promise<Res> {
  const result = await httpsCallable<Req | undefined, Res>(functions, name)(data);
  return result.data;
}

export const callGetBalance = () => call<void, UserBalance>('getBalance');

export const callCreateCheckout = async (tier: PaidTier) =>
  (await call<{ tier: PaidTier }, { url: string }>('createCheckout', { tier })).url;

export const callCreateTopupCheckout = async (amount: number) =>
  (await call<{ amount: number }, { url: string }>('createTopupCheckout', { amount })).url;

export const callCreatePortalSession = async () =>
  (await call<void, { url: string }>('createPortalSession')).url;
