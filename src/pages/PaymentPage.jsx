import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CreditCard } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../services/api';
import styles from './PaymentPage.module.css';

const STEPS = [
    { number: 1, label: 'Endereço',  sub: 'Dados de entrega' },
    { number: 2, label: 'Frete',     sub: 'Método de envio' },
    { number: 3, label: 'Revisão',   sub: 'Confirmar pedido' },
    { number: 4, label: 'Pagamento', sub: 'Forma de pagamento' },
];

const CURRENT_STEP = 4;

const fmt = (n) => `R$ ${Number(n).toFixed(2).replace('.', ',')}`;

export default function PaymentPage() {
    const { user }     = useAuth();
    const { state }    = useLocation();
    const navigate     = useNavigate();
    const brickController = useRef(null);
    const [error, setError]     = useState('');
    const [loading, setLoading] = useState(false);

    const orderId     = state?.orderId;
    const cartItems   = state?.cartItems   || [];
    const subtotal    = state?.subtotal    || 0;
    const shippingPrice = state?.shippingPrice || 0;
    const discount    = state?.discount    || 0;
    const total       = state?.total       || 0;
    const couponApplied  = state?.couponApplied  || '';
    const couponDiscount = state?.couponDiscount || 0;
    const discountAmt = (subtotal * couponDiscount) / 100;

    useEffect(() => {
        if (!orderId || !window.MercadoPago) return;
        if (brickController.current) return;

        const mp = new window.MercadoPago(import.meta.env.VITE_MP_PUBLIC_KEY, {
            locale: 'pt-BR',
        });

        mp.bricks().create('payment', 'payment-brick-container', {
            initialization: {
                amount: total,
                payer: {
                    firstName: user?.name?.split(' ')[0] || '',
                    lastName:  user?.name?.split(' ').slice(1).join(' ') || '',
                    email:     user?.email || '',
                },
            },
            customization: {
                paymentMethods: {
                    creditCard:      'all',
                    debitCard:       'all',
                    ticket:          'all',
                    bankTransfer:    'all',
                    maxInstallments: 12,
                },
                payer: {
                    entityType: 'individual',
                },
            },
            callbacks: {
                onReady: () => {},
                onError: (err) => {
                    console.error('Brick error:', err);
                    setError('Erro ao carregar formulário de pagamento.');
                },
                onSubmit: async ({ formData }) => {
                    setLoading(true);
                    setError('');
                    try {
                        const response = await api.post(`/orders/${orderId}/payments`, {
                            idempotencyKey:       `${orderId}-${Date.now()}`,
                            token:                formData.token || null,
                            paymentMethodId:      formData.payment_method_id,
                            issuerId:             formData.issuer_id || null,
                            installments:         formData.installments || 1,
                            email:                formData.payer?.email || user?.email,
                            identificationType:   formData.payer?.identification?.type || null,
                            identificationNumber: formData.payer?.identification?.number || null,
                        });

                        navigate('/confirmacao', {
                            state: {
                                ...state,
                                payment:       response.payment,
                                paymentMethod: formData.payment_method_id,
                            },
                        });
                    } catch (err) {
                        setError(err instanceof ApiError ? err.message : 'Erro ao processar pagamento.');
                        setLoading(false);
                    }
                },
            },
        }).then((controller) => {
            brickController.current = controller;
        });

        return () => {
            brickController.current?.unmount();
            brickController.current = null;
        };
    }, [orderId]);

    if (!orderId) return null;

    return (
        <main className={styles.page}>
            <div className="container">

                {/* Stepper */}
                <div className={styles.stepper}>
                    {STEPS.map((step, idx) => {
                        const isActive    = step.number === CURRENT_STEP;
                        const isCompleted = step.number < CURRENT_STEP;
                        return (
                            <div key={step.number} className={styles.stepperItem}>
                                {idx > 0 && (
                                    <div className={`${styles.stepLine} ${isCompleted ? styles.stepLineDone : ''}`} />
                                )}
                                <div className={styles.stepCircleWrap}>
                                    <div className={`${styles.stepCircle} ${isActive ? styles.stepActive : ''} ${isCompleted ? styles.stepDone : ''}`}>
                                        {isCompleted ? (
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                                                stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                                <polyline points="20 6 9 17 4 12" />
                                            </svg>
                                        ) : step.number}
                                    </div>
                                    <div className={styles.stepLabels}>
                                        <span className={`${styles.stepLabel} ${isActive ? styles.stepLabelActive : ''} ${isCompleted ? styles.stepLabelDone : ''}`}>
                                            {step.label}
                                        </span>
                                        <span className={styles.stepSub}>{step.sub}</span>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>

                <div className={styles.layout}>
                    {/* Coluna principal — Brick do MP */}
                    <div className={styles.leftCol}>
                        <div className={styles.section}>
                            <div className={styles.sectionHeader}>
                                <CreditCard size={20} className={styles.sectionIcon} />
                                <div>
                                    <h2 className={styles.sectionTitle}>Forma de Pagamento</h2>
                                    <p className={styles.sectionSub}>Escolha como deseja pagar</p>
                                </div>
                            </div>

                            {error && (
                                <p style={{ color: '#D72638', fontSize: '0.875rem', marginBottom: '1rem' }}>
                                    {error}
                                </p>
                            )}

                            {loading && (
                                <p style={{ color: 'var(--color-gray-500)', fontSize: '0.875rem', marginBottom: '1rem' }}>
                                    Processando pagamento...
                                </p>
                            )}

                            <div id="payment-brick-container" />
                        </div>
                    </div>

                    {/* Coluna lateral — Resumo */}
                    <div className={styles.rightCol}>
                        <div className={styles.summary}>
                            <h2 className={styles.summaryTitle}>Resumo do Pedido</h2>

                            <div className={styles.summaryItems}>
                                {cartItems.map((item) => (
                                    <div key={`${item.id}-${item.selectedSize}`} className={styles.summaryItem}>
                                        <img src={item.image} alt={item.name} className={styles.summaryItemImg} />
                                        <div className={styles.summaryItemInfo}>
                                            <span className={styles.summaryItemName}>{item.name}</span>
                                            {item.selectedSize && (
                                                <span className={styles.summaryItemMeta}>
                                                    {item.selectedSize} • Qtd: {item.quantity}
                                                </span>
                                            )}
                                            <span className={styles.summaryItemPrice}>
                                                {fmt(item.price * item.quantity)}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className={styles.totals}>
                                <div className={styles.totalRow}>
                                    <span>Subtotal</span>
                                    <span>{fmt(subtotal)}</span>
                                </div>
                                <div className={styles.totalRow}>
                                    <span>Frete</span>
                                    <span>{fmt(shippingPrice)}</span>
                                </div>
                                {couponDiscount > 0 && (
                                    <div className={`${styles.totalRow} ${styles.discountRow}`}>
                                        <span>Desconto {couponApplied && `(${couponApplied})`}</span>
                                        <span>- {fmt(discountAmt)}</span>
                                    </div>
                                )}
                                <div className={`${styles.totalRow} ${styles.totalFinal}`}>
                                    <span>Total</span>
                                    <span>{fmt(total)}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </main>
    );
}