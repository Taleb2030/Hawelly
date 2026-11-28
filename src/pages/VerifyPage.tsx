// شاشة التوثيق (02 §7): رقم واتساب + 1 إلى 3 صور للجواز.
// الصور تُرفع إلى passports/{user_id}/ ثم submit_verification. لا يمكن حذفها بعد الرفع.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth, useMe } from '../auth/AuthProvider';
import { TopBar } from '../components/common';
import { CameraIcon, ClipIcon, CloseIcon, LockIcon } from '../components/icons';
import { Button, Card, ErrorBox, Field, Input, Notice, Select } from '../components/ui';
import { useAction } from '../hooks/useAsync';
import { AppError, rpc, uploadFile } from '../lib/api';
import { compressImage, pickImages } from '../services/camera';

type Photo = { id: string; file: File; url: string };
type Code = '+7' | '+222' | 'other';

export function VerifyPage() {
  const { t } = useTranslation();
  const me = useMe();
  const { refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState<Code>('+7');
  const [otherCode, setOtherCode] = useState('+');
  const [number, setNumber] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [stage, setStage] = useState<'idle' | 'uploading'>('idle');
  const { busy, error, run } = useAction();

  // تحرير المعاينات عند مغادرة الصفحة فقط
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  if (me.status !== 'unverified' && me.status !== 'rejected') return <Navigate to="/profile" replace />;

  const prefix = code === 'other' ? otherCode.replace(/[^+0-9]/g, '') : code;
  const digits = number.replace(/[^0-9]/g, '');
  const whatsapp = `${prefix.startsWith('+') ? prefix : `+${prefix}`}${digits}`;
  const numberOk = /^\+[1-9][0-9]{7,14}$/.test(whatsapp);
  const canSubmit = numberOk && photos.length >= 1 && photos.length <= 3;

  const add = async (source: 'camera' | 'gallery') => {
    const files = await pickImages(source, true);
    setPhotos((ps) => [...ps, ...files.map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }))].slice(0, 3));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    const ok = await run(async () => {
      setStage('uploading');
      const paths: string[] = [];
      for (const p of photos) {
        // جودة أعلى من صور المحادثة: يجب أن تُقرأ بيانات الجواز
        const img = await compressImage(p.file, 2400, 0.9);
        if (img.blob.size > 10 * 1024 * 1024) throw new AppError('IMAGE_TOO_LARGE');
        const path = `${me.id}/${p.id}.${img.ext}`;
        await uploadFile('passports', path, img.blob, img.type);
        paths.push(path);
      }
      await rpc('submit_verification', { p_whatsapp: whatsapp, p_passport_paths: paths });
      await refreshProfile();
      return true;
    });
    setStage('idle');
    if (ok) navigate('/profile', { replace: true });
  };

  return (
    <>
      <TopBar back="/profile" title={t('verify.title')} />
      <form onSubmit={submit} className="space-y-4 p-4">
        <Card title={t('verify.whatsapp')}>
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <Select value={code} onChange={(e) => setCode(e.target.value as Code)} aria-label={t('verify.country')} className="w-auto">
              <option value="+7">{t('verify.russia')}</option>
              <option value="+222">{t('verify.mauritania')}</option>
              <option value="other">{t('verify.other')}</option>
            </Select>
            <Input value={number} onChange={(e) => setNumber(e.target.value)} inputMode="tel" dir="ltr" placeholder={t('verify.number')} autoComplete="tel-national" />
          </div>
          {code === 'other' && (
            <div className="mt-2">
              <Field label={t('verify.otherCode')}>{(id) => <Input id={id} value={otherCode} onChange={(e) => setOtherCode(e.target.value)} inputMode="tel" dir="ltr" placeholder="+33" />}</Field>
            </div>
          )}
          <p className="ltr-nums mt-2 text-xs text-muted">{digits ? whatsapp : ''}</p>
          {number && !numberOk && <p className="text-xs text-danger">{t('verify.invalidNumber')}</p>}
        </Card>

        <Card title={t('verify.photos')}>
          <p className="mb-3 text-xs text-muted">{t('verify.photosHint')}</p>
          {photos.length > 0 && (
            <div className="mb-3 grid grid-cols-3 gap-2">
              {photos.map((p) => (
                <div key={p.id} className="relative overflow-hidden rounded-lg bg-surface-2 ring-1 ring-border">
                  <img src={p.url} alt="" className="aspect-[3/4] w-full object-cover" />
                  {stage === 'idle' && (
                    <button type="button" onClick={() => setPhotos((ps) => ps.filter((x) => x.id !== p.id))} className="absolute end-1 top-1 rounded-full bg-slate-900/70 p-1 text-white" aria-label={t('common.remove')}>
                      <CloseIcon className="size-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {photos.length < 3 && (
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" onClick={() => add('camera')}><CameraIcon className="size-5" />{t('verify.camera')}</Button>
              <Button type="button" onClick={() => add('gallery')}><ClipIcon className="size-5" />{t('verify.gallery')}</Button>
            </div>
          )}
        </Card>

        <Notice tone="warning"><span className="flex gap-2"><LockIcon className="mt-0.5 size-4 shrink-0" />{t('verify.notice')}</span></Notice>
        <ErrorBox error={error} />
        <Button type="submit" variant="primary" className="w-full py-3" loading={busy} disabled={!canSubmit}>
          {stage === 'uploading' ? t('verify.uploading') : t('verify.submit')}
        </Button>
      </form>
    </>
  );
}
