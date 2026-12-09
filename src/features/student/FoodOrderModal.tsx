import { useMemo, useRef, useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ActionButton } from '../../components/ui/ActionButton';
import { ErrorAlert } from '../../components/ui/ErrorAlert';
import { submitFoodOrderAndJoinRpc } from '../../lib/api';
import { getServiceMeta } from '../../lib/constants';
import { mapRpcError } from '../../lib/errors';
import { formatInr, FOOD_DEMO_MENUS, isFoodOutletSlug } from '../../lib/foodMenus';
import type { FoodOrderInputItem, StudentServiceOverview } from '../../lib/types';

interface FoodOrderModalProps {
  outlet: StudentServiceOverview | null;
  offline: boolean;
  onClose: () => void;
  onSuccess: (tokenId: string) => Promise<void>;
}

interface CartEntry {
  key: string;
  name: string;
  unitPriceInr: number;
  quantity: number;
  isCustom: boolean;
}

function makePreviewRef(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `DEMO-${prefix}-${rand}`;
}

export function FoodOrderModal({
  outlet,
  offline,
  onClose,
  onSuccess,
}: FoodOrderModalProps) {
  const [step, setStep] = useState<'menu' | 'checkout'>('menu');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [customError, setCustomError] = useState<string | null>(null);
  const [previewRef, setPreviewRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const menuItems = useMemo(() => {
    if (!outlet || !isFoodOutletSlug(outlet.slug)) return [];
    return FOOD_DEMO_MENUS[outlet.slug];
  }, [outlet]);

  const totalAmount = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPriceInr * item.quantity, 0),
    [cart],
  );

  const totalItems = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  if (!outlet) return null;

  const meta = getServiceMeta(outlet.slug);

  function getQty(key: string): number {
    return cart.find((c) => c.key === key)?.quantity ?? 0;
  }

  function updateCatalogItem(name: string, unitPriceInr: number, delta: number) {
    const key = `cat:${name}`;
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (!existing) {
        if (delta <= 0) return prev;
        return [...prev, { key, name, unitPriceInr, quantity: 1, isCustom: false }];
      }
      const nextQty = Math.min(20, existing.quantity + delta);
      if (nextQty <= 0) {
        return prev.filter((c) => c.key !== key);
      }
      return prev.map((c) => (c.key === key ? { ...c, quantity: nextQty } : c));
    });
  }

  function updateCartQuantity(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((c) =>
          c.key === key ? { ...c, quantity: Math.min(20, c.quantity + delta) } : c,
        )
        .filter((c) => c.quantity > 0),
    );
  }

  function removeCartItem(key: string) {
    setCart((prev) => prev.filter((c) => c.key !== key));
  }

  function handleAddCustomItem(e: FormEvent) {
    e.preventDefault();
    setCustomError(null);
    const trimmedName = customName.trim();
    const parsedPrice = Number.parseInt(customPrice, 10);
    const parsedQty = Number.parseInt(customQty, 10);

    if (!trimmedName || trimmedName.length > 50) {
      setCustomError('Enter an item name (1–50 characters).');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 1 || parsedPrice > 5000) {
      setCustomError('Enter a valid positive price between ₹1 and ₹5000.');
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty < 1 || parsedQty > 20) {
      setCustomError('Quantity must be between 1 and 20.');
      return;
    }
    if (cart.length >= 20) {
      setCustomError('Maximum 20 line items per order.');
      return;
    }

    const key = `custom:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setCart((prev) => [
      ...prev,
      {
        key,
        name: trimmedName,
        unitPriceInr: parsedPrice,
        quantity: parsedQty,
        isCustom: true,
      },
    ]);
    setCustomName('');
    setCustomPrice('');
    setCustomQty('1');
    setShowCustomForm(false);
  }

  function handleProceedToCheckout() {
    if (cart.length === 0) return;
    setPreviewRef(makePreviewRef(outlet!.code_prefix));
    setSubmitError(null);
    setStep('checkout');
  }

  async function handleContinueWithoutPayment() {
    if (!outlet || cart.length === 0 || submitting || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const payload: FoodOrderInputItem[] = cart.map((c) => ({
        name: c.name,
        quantity: c.quantity,
        unit_price_inr: c.unitPriceInr,
        is_custom: c.isCustom,
      }));
      const res = await submitFoodOrderAndJoinRpc(outlet.slug, payload);
      if (!res.ok || !res.data?.token?.id) {
        setSubmitError(mapRpcError(res.code, res.message));
        return;
      }
      await onSuccess(res.data.token.id);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Could not submit demo order. Please check your connection and try again.',
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  const qrPayload = `QUEUELESS-DEMO|REF:${previewRef}|OUTLET:${outlet.slug}|TOTAL_INR:${totalAmount}|NO-PAYMENT`;

  return (
    <div
      className="fixed inset-0 z-40 bg-on-surface/40 flex items-end sm:items-center justify-center sm:p-gutter-lg"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="food-modal-title"
        className="w-full max-w-[440px] max-h-[92vh] rounded-t-xl sm:rounded-lg bg-surface-card border-t sm:border border-border-subtle flex flex-col overflow-hidden"
      >
        {/* Header */}
        <header className="px-gutter-lg py-gutter-md border-b border-border-subtle flex items-center justify-between gap-gutter-sm shrink-0 bg-surface-card">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <span className="w-9 h-9 rounded-sm bg-primary-tint text-on-primary-tint flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                {meta.icon}
              </span>
            </span>
            <div className="min-w-0">
              <h2 id="food-modal-title" className="font-headline text-headline-md text-on-surface truncate">
                {step === 'menu' ? `${outlet.name} Menu` : 'Demo QR Checkout'}
              </h2>
              <p className="font-label text-label-sm text-on-surface-muted truncate">
                Fictional demonstration menu &amp; prices
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            disabled={submitting}
            onClick={onClose}
            className="w-[44px] h-[44px] rounded text-on-surface-muted inline-flex items-center justify-center hover:bg-surface-container shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
          {step === 'menu' ? (
            <>
              {/* Preloaded Menu Items */}
              <div className="flex flex-col gap-gutter-sm">
                {menuItems.map((item) => {
                  const key = `cat:${item.name}`;
                  const qty = getQty(key);

                  return (
                    <div
                      key={item.name}
                      className={`rounded-md border p-gutter-md flex items-center justify-between gap-gutter-sm ${
                        qty > 0
                          ? 'bg-primary-tint/40 border-primary/40'
                          : 'bg-surface border-border-subtle'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-headline text-title-md text-on-surface">{item.name}</p>
                        <p className="font-mono text-token-mono text-primary tabular-nums">
                          {formatInr(item.priceInr)}
                        </p>
                      </div>

                      {qty === 0 ? (
                        <ActionButton
                          variant="secondary"
                          icon="add"
                          onClick={() => updateCatalogItem(item.name, item.priceInr, 1)}
                          className="!px-gutter-md !text-label-md shrink-0"
                        >
                          Add
                        </ActionButton>
                      ) : (
                        <div className="flex items-center gap-gutter-xs shrink-0">
                          <button
                            type="button"
                            aria-label={`Decrease ${item.name}`}
                            onClick={() => updateCatalogItem(item.name, item.priceInr, -1)}
                            className="w-[38px] h-[38px] rounded bg-surface-card border border-border-subtle text-on-surface font-headline inline-flex items-center justify-center"
                          >
                            −
                          </button>
                          <span className="w-7 text-center font-metric text-title-md text-on-surface tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase ${item.name}`}
                            onClick={() => updateCatalogItem(item.name, item.priceInr, 1)}
                            className="w-[38px] h-[38px] rounded bg-primary text-on-primary font-headline inline-flex items-center justify-center"
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Other / Custom Item */}
              <div className="rounded-md border border-border-subtle bg-surface p-gutter-md flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div>
                    <p className="font-headline text-label-lg text-on-surface">Other Item</p>
                    <p className="font-body text-body-sm text-on-surface-muted">
                      Enter a custom item (unverified demonstration price).
                    </p>
                  </div>
                  <ActionButton
                    variant="outline"
                    icon={showCustomForm ? 'expand_less' : 'add'}
                    onClick={() => {
                      setShowCustomForm((prev) => !prev);
                      setCustomError(null);
                    }}
                    className="!px-gutter-sm !text-label-sm shrink-0"
                  >
                    {showCustomForm ? 'Hide' : 'Other'}
                  </ActionButton>
                </div>

                {showCustomForm ? (
                  <form onSubmit={handleAddCustomItem} className="flex flex-col gap-gutter-sm pt-gutter-xs border-t border-border-subtle">
                    <input
                      type="text"
                      maxLength={50}
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="Custom food item name"
                      className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface"
                    />
                    <div className="grid grid-cols-2 gap-gutter-sm">
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        value={customPrice}
                        onChange={(e) => setCustomPrice(e.target.value)}
                        placeholder="Price (₹)"
                        className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface"
                      />
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={customQty}
                        onChange={(e) => setCustomQty(e.target.value)}
                        placeholder="Qty"
                        className="min-h-[44px] rounded bg-surface-card border border-border-subtle px-gutter-md font-body text-body-md text-on-surface"
                      />
                    </div>
                    {customError ? <ErrorAlert message={customError} /> : null}
                    <ActionButton type="submit" variant="secondary" icon="add">
                      Add custom item
                    </ActionButton>
                  </form>
                ) : null}
              </div>

              {/* Selected Cart Items */}
              {cart.length > 0 ? (
                <div className="rounded-md border border-border-subtle bg-surface-card p-gutter-md flex flex-col gap-gutter-sm">
                  <p className="font-headline text-label-lg text-on-surface">
                    Selected items ({totalItems})
                  </p>
                  <div className="divide-y divide-border-subtle">
                    {cart.map((c) => (
                      <div
                        key={c.key}
                        className="py-gutter-xs flex items-center justify-between gap-gutter-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-body text-body-md text-on-surface truncate">
                            {c.quantity}× {c.name}
                            {c.isCustom ? ' (Demo custom)' : ''}
                          </p>
                          <p className="font-mono text-label-sm text-on-surface-muted tabular-nums">
                            {formatInr(c.unitPriceInr)} each · {formatInr(c.unitPriceInr * c.quantity)}
                          </p>
                        </div>
                        <div className="flex items-center gap-gutter-xs shrink-0">
                          {c.isCustom ? (
                            <>
                              <button
                                type="button"
                                aria-label={`Decrease ${c.name}`}
                                onClick={() => updateCartQuantity(c.key, -1)}
                                className="w-[34px] h-[34px] rounded bg-surface-container text-on-surface font-headline"
                              >
                                −
                              </button>
                              <button
                                type="button"
                                aria-label={`Increase ${c.name}`}
                                onClick={() => updateCartQuantity(c.key, 1)}
                                className="w-[34px] h-[34px] rounded bg-surface-container text-on-surface font-headline"
                              >
                                +
                              </button>
                            </>
                          ) : null}
                          <button
                            type="button"
                            aria-label={`Remove ${c.name}`}
                            onClick={() => removeCartItem(c.key)}
                            className="w-[34px] h-[34px] rounded bg-error-container text-on-error-container inline-flex items-center justify-center"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                              delete
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            /* Step 2: Demo QR Checkout */
            <div className="flex flex-col gap-gutter-md">
              <div
                role="status"
                className="rounded-md bg-warning-container text-on-warning-container border border-warning/20 p-gutter-md flex items-start gap-gutter-sm"
              >
                <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
                  info
                </span>
                <p className="font-headline text-label-md">
                  DEMO PAYMENT — No money will be transferred.
                </p>
              </div>

              {/* Demo QR Code */}
              <div className="rounded-md bg-surface border border-border-subtle p-gutter-lg flex flex-col items-center gap-gutter-sm">
                <div className="p-gutter-md rounded-md bg-surface-card border border-border-subtle">
                  <QRCodeSVG
                    value={qrPayload}
                    size={168}
                    level="M"
                    bgColor="#FFFFFF"
                    fgColor="#18221D"
                  />
                </div>
                <p className="font-mono text-token-mono text-on-surface-muted tabular-nums">
                  Demo preview ref: {previewRef}
                </p>
                <p className="font-body text-body-sm text-on-surface-muted text-center">
                  Demo checkout preview only — not a collection ticket. Press Continue without
                  payment to receive your real {outlet.name} queue token.
                </p>
              </div>

              {/* Order Summary */}
              <div className="rounded-md bg-surface-card border border-border-subtle p-gutter-md flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between pb-gutter-xs border-b border-border-subtle">
                  <span className="font-headline text-title-md text-on-surface">{outlet.name}</span>
                  <span className="px-gutter-xs py-0.5 rounded-xs bg-warning-container text-on-warning-container font-label text-label-sm">
                    Demo · Unpaid
                  </span>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  {cart.map((c) => (
                    <div key={c.key} className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-body text-body-sm text-on-surface">
                        {c.quantity}× {c.name}
                        {c.isCustom ? ' (Custom demo)' : ''}
                      </span>
                      <span className="font-mono text-body-sm text-on-surface tabular-nums">
                        {formatInr(c.unitPriceInr * c.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="pt-gutter-sm border-t border-border-subtle flex items-center justify-between">
                  <span className="font-headline text-title-md text-on-surface">Total amount</span>
                  <span className="font-metric text-metric-lg text-primary tabular-nums">
                    {formatInr(totalAmount)}
                  </span>
                </div>
              </div>

              {submitError ? <ErrorAlert message={submitError} /> : null}

              <div className="flex flex-col gap-gutter-sm">
                <ActionButton
                  variant="primary"
                  loading={submitting}
                  disabled={offline}
                  onClick={() => void handleContinueWithoutPayment()}
                  className="w-full"
                >
                  Continue without payment
                </ActionButton>
                <div className="grid grid-cols-2 gap-gutter-sm">
                  <ActionButton
                    variant="outline"
                    disabled={submitting}
                    onClick={() => {
                      setSubmitError(null);
                      setStep('menu');
                    }}
                  >
                    Edit order
                  </ActionButton>
                  <ActionButton
                    variant="danger"
                    disabled={submitting}
                    onClick={onClose}
                  >
                    Cancel order
                  </ActionButton>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Bottom Checkout Bar (Menu step only) */}
        {step === 'menu' ? (
          <footer className="px-gutter-lg py-gutter-md border-t border-border-subtle bg-surface-card flex items-center justify-between gap-gutter-md shrink-0">
            <div>
              <p className="font-label text-label-sm text-on-surface-muted">
                Demo total ({totalItems} {totalItems === 1 ? 'item' : 'items'})
              </p>
              <p className="font-metric text-metric-lg text-on-surface tabular-nums">
                {formatInr(totalAmount)}
              </p>
            </div>
            <ActionButton
              variant="primary"
              disabled={cart.length === 0 || offline}
              onClick={handleProceedToCheckout}
            >
              Demo checkout
            </ActionButton>
          </footer>
        ) : null}
      </div>
    </div>
  );
}
