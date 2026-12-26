import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type {
  CreatePaymentLinkInput,
  CreateTransactionInput,
  PaymentDto,
  PaymentListDto,
  PaymentListQuery,
  PaymentSettingsDto,
  PaymentSettingsInput,
  UpdatePaymentInput,
} from '@muvance/shared';
import { api, errorMessage, toQuery } from '@/lib/api-client';

const keys = {
  all: ['accounts'] as const,
  list: (q: PaymentListQuery) => ['accounts', 'payments', q] as const,
  settings: ['accounts', 'settings'] as const,
  duplicates: (id: string) => ['accounts', 'duplicates', id] as const,
  myLinks: (leadId?: string) => ['accounts', 'my-links', leadId ?? null] as const,
};

export const paymentsQueryString = (q: PaymentListQuery) =>
  toQuery({
    view: q.view,
    q: q.q,
    from: q.from,
    to: q.to,
    purpose: q.purpose,
    source: q.source,
    leadId: q.leadId,
    page: q.page,
    pageSize: q.pageSize,
  });

export function usePayments(q: PaymentListQuery, enabled = true) {
  return useQuery({
    queryKey: keys.list(q),
    queryFn: () => api.get<PaymentListDto>(`/accounts/payments${paymentsQueryString(q)}`),
    enabled,
    placeholderData: keepPreviousData,
    // Clients pay while the page is open.
    refetchInterval: 60_000,
  });
}

/** The links the signed-in person made: for people who may make links but not see Accounts. */
export function useMyLinks(leadId?: string, enabled = true) {
  return useQuery({
    queryKey: keys.myLinks(leadId),
    queryFn: () => api.get<{ items: PaymentDto[] }>(`/accounts/my-links${toQuery({ leadId })}`),
    enabled,
    // Clients pay while the page is open.
    refetchInterval: 60_000,
  });
}

export function usePaymentSettings() {
  return useQuery({
    queryKey: keys.settings,
    queryFn: () => api.get<PaymentSettingsDto>('/accounts/settings'),
  });
}

export function useDuplicates(payment: PaymentDto | null) {
  return useQuery({
    queryKey: keys.duplicates(payment?.id ?? ''),
    queryFn: () =>
      api.get<{ id: string; ref: string }[]>(`/accounts/payments/${payment!.id}/duplicates`),
    enabled: !!payment?.trxId,
  });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: keys.all });
}

export function useCreateLink() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: CreatePaymentLinkInput) => api.post<PaymentDto>('/accounts/links', input),
    onSuccess: () => void refresh(),
  });
}

export function useCreateTransaction() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (input: CreateTransactionInput) =>
      api.post<PaymentDto>('/accounts/payments', input),
    onSuccess: () => void refresh(),
  });
}

export function useUpdatePayment() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, ...input }: UpdatePaymentInput & { id: string }) =>
      api.patch<PaymentDto>(`/accounts/payments/${id}`, input),
    onSuccess: () => void refresh(),
    onError: (error) => toast.error(errorMessage(error)),
  });
}

export function useDeletePayment() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/accounts/payments/${id}`),
    onSuccess: () => void refresh(),
    onError: (error) => toast.error(errorMessage(error)),
  });
}

export function useSavePaymentSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PaymentSettingsInput) =>
      api.put<PaymentSettingsDto>('/accounts/settings', input),
    onSuccess: (data) => queryClient.setQueryData(keys.settings, data),
  });
}
