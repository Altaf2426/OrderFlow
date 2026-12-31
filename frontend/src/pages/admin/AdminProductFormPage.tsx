import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/admin';
import { normalizeError } from '../../api/errors';
import { Button } from '../../components/ui/Button';
import { TextAreaField, TextField } from '../../components/ui/Field';
import { ErrorState, PageLoader } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { applyServerErrors } from '../../utils/forms';
import { productSchema, type ProductFormValues } from '../../utils/schemas';

export function AdminProductFormPage() {
  const { id: idParam } = useParams();
  const id = idParam ? Number(idParam) : null;
  const editing = id !== null;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [message, setMessage] = useState<string | null>(null);
  const product = useQuery({ queryKey: ['admin', 'product', id], queryFn: () => adminApi.product(id!), enabled: editing });
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: { sku: '', name: '', description: '', category: '', initialStock: 0 },
  });

  useEffect(() => {
    if (product.data) reset({ sku: product.data.sku, name: product.data.name, description: product.data.description ?? '', category: product.data.category, price: product.data.price });
  }, [product.data, reset]);

  const save = useMutation({
    mutationFn: (v: ProductFormValues) => {
      const body = { sku: v.sku, name: v.name, description: v.description?.trim() || undefined, category: v.category, price: v.price };
      return editing
        ? adminApi.updateProduct(id!, { ...body, version: product.data?.version })
        : adminApi.createProduct({ ...body, initialStock: v.initialStock ?? 0 });
    },
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: ['admin'] });
      void qc.invalidateQueries({ queryKey: ['products'] });
      toast.success(editing ? `${p.name} saved` : `${p.name} created`);
      navigate('/admin/products');
    },
    onError: (e) => {
      const err = normalizeError(e);
      if (err.code === 'DUPLICATE_SKU') setError('sku', { message: 'Another product already uses this SKU.' });
      else if (err.code === 'STALE_PRODUCT' || err.code === 'CONCURRENT_MODIFICATION') {
        setMessage('Someone else changed this product while you were editing. Reload the latest version, then re-apply your changes.');
      } else if (!(err.code === 'VALIDATION_FAILED' && applyServerErrors(err, setError, ['sku', 'name', 'category', 'price', 'description']))) setMessage(err.message);
    },
  });

  if (editing && product.isPending) return <PageLoader label="Loading product…" />;
  if (editing && product.isError) return <ErrorState error={product.error} onRetry={() => void product.refetch()} />;

  return (
    <div className="max-w-xl">
      <Link to="/admin/products" className="text-sm text-brand underline">← Products</Link>
      <h1 className="mt-3">{editing ? 'Edit product' : 'New product'}</h1>
      <form onSubmit={handleSubmit((v) => { setMessage(null); save.mutate(v); })} noValidate className="mt-6 space-y-4">
        {message && (
          <div role="alert" className="rounded-md border border-danger/30 bg-danger-tint px-3 py-2 text-sm text-danger">
            <p>{message}</p>
            {editing && <button type="button" className="mt-1 font-medium underline" onClick={() => { setMessage(null); void product.refetch(); }}>Reload latest version</button>}
          </div>
        )}
        <TextField label="SKU" error={errors.sku?.message} hint="Unique. Letters, digits, “.”, “_” and “-”. Stored in capitals." {...register('sku')} />
        <TextField label="Name" error={errors.name?.message} {...register('name')} />
        <TextAreaField label="Description" rows={4} error={errors.description?.message} {...register('description')} />
        <TextField label="Category" error={errors.category?.message} {...register('category')} />
        <TextField label="Price (USD)" type="number" step="0.01" min="0" inputMode="decimal" error={errors.price?.message} {...register('price')} />
        {!editing && <TextField label="Initial stock" type="number" step="1" min="0" error={errors.initialStock?.message} hint="Later changes go through “Adjust stock” so they’re audited." {...register('initialStock')} />}
        <div className="flex gap-3"><Button type="submit" loading={save.isPending}>{editing ? 'Save changes' : 'Create product'}</Button><Link to="/admin/products" className="inline-flex items-center rounded-md px-4 py-2 text-sm font-medium text-ink-soft hover:bg-paper-sunk">Cancel</Link></div>
      </form>
    </div>
  );
}
