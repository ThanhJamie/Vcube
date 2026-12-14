import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button, Card, Field, Icon, Input } from '@frontend/ui';
import { ENABLE_GOOGLE_OAUTH, ENABLE_PASSWORD_RESET } from '@frontend/lib/authFlags';
import { sanitizeRedirectPath, buildAuthSwitchHref } from '@frontend/lib/authRedirect';

const ROLE_HOME: Partial<Record<string, string>> = { admin: '/admin', designer: '/designer', lab: '/lab' };

export const LoginView: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { signInWithEmail, signInWithGoogle } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // UI-013: KHÔNG dùng hộp thoại chặn UI của trình duyệt. Ghi chú luồng quên mật khẩu hiển thị inline.
  const [notice, setNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setNotice(null);

    if (!email.trim() || !password) {
      setErrorMessage('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }

    setIsLoading(true);
    try {
      const role = await signInWithEmail(email.trim(), password);
      // UX-02: quay lại đúng chỗ vừa bị chặn (`?redirectTo=` do ProtectedRoute/RoleGuard gắn).
      // Trước đây giá trị này đi qua adapter chuỗi "screen" nên path lạ (`/orders`) rơi về
      // trang chủ; nay navigate thẳng bằng router, sau khi lọc open-redirect.
      // `replace` để nút Back không quay lại form đăng nhập vừa hoàn tất.
      // Không có trang đang dở ⇒ admin/designer/xưởng vào thẳng khu làm việc của mình.
      const back = searchParams.get('redirectTo');
      navigate(back ? sanitizeRedirectPath(back) : (role && ROLE_HOME[role]) || '/', { replace: true });
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          ('Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.')
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    try {
      setIsGoogleLoading(true);
      setErrorMessage(null);
      setNotice(null);
      await signInWithGoogle();
      navigate(sanitizeRedirectPath(searchParams.get('redirectTo')), { replace: true });
    } catch (err: any) {
      setErrorMessage(err?.message || ('Không thể kết nối Google OAuth.'));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100dvh-80px)] items-center justify-center bg-canvas px-4 py-12 sm:px-6">
      <Card variant="soft" padding="lg" className="mx-auto w-full max-w-md sm:p-8">

        {/* Top Header Banner */}
        <div className="text-center">
          <div className="mx-auto mb-3 grid size-10 place-items-center rounded-md bg-primary text-primary-fg">
            <Icon name="view_in_ar" size={20} />
          </div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-fg-muted">
            Trung tâm Laytr1x
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-fg">
            Đăng Nhập
          </h1>
        </div>

        {/* Form Body */}
        <div className="mt-6">
          {errorMessage && (
            <div role="alert" className="mb-6 flex items-start gap-2 rounded-md border border-danger/20 bg-danger-tint p-3 text-sm text-danger">
              <Icon name="error" size={16} className="mt-0.5 shrink-0 text-danger" />
              <span className="font-medium leading-relaxed">{errorMessage}</span>
            </div>
          )}

          {notice && (
            <div role="status" className="mb-6 flex items-start gap-2 rounded-md border border-info/20 bg-info-tint p-3 text-sm text-info">
              <Icon name="info" size={16} className="mt-0.5 shrink-0 text-info" />
              <span className="font-medium leading-relaxed">{notice}</span>
            </div>
          )}

          {/* `noValidate`: tắt tooltip tiếng Anh của trình duyệt, để `handleLogin` hiện lỗi VI inline. */}
          <form onSubmit={handleLogin} noValidate className="space-y-5">
            <Field label="Email hoặc Mã định danh" required>
              {(control) => (
                <div className="relative">
                  <Icon
                    name="mail"
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle"
                  />
                  <Input
                    {...control}
                    type="text"
                    inputMode="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@domain.vn"
                    className="pl-10"
                  />
                </div>
              )}
            </Field>

            <Field label="Mật khẩu" required>
              {(control) => (
                <div className="relative">
                  <Icon
                    name="lock"
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle"
                  />
                  <Input
                    {...control}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="pl-10 pr-12"
                  />
                  <Button
                    iconOnly
                    variant="ghost"
                    size="sm"
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2"
                    leadingIcon={<Icon name={showPassword ? 'visibility_off' : 'visibility'} size={16} />}
                  />
                </div>
              )}
            </Field>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              {ENABLE_PASSWORD_RESET && (
                <button
                  type="button"
                  onClick={() =>
                    setNotice(
                      'Tính năng đặt lại mật khẩu qua email chưa được bật. Vui lòng liên hệ bộ phận hỗ trợ Laytr1x để được cấp lại quyền truy cập.'
                    )
                  }
                  className="inline-flex min-h-11 items-center rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Quên mật khẩu?
                </button>
              )}
              {/* Cờ reset đang tắt (chưa có SMTP) ⇒ KHÔNG giả lập gửi mail.
                  Nút vẫn phản hồi khi bấm bằng ghi chú trạng thái đúng + kênh hỗ trợ
                  thực có trong app (trợ lý góc phải / thông tin ở chân trang). */}
              {!ENABLE_PASSWORD_RESET && (
                <button
                  type="button"
                  onClick={() =>
                    setNotice(
                      'Đặt lại mật khẩu qua email chưa được bật vì hệ thống chưa cấu hình dịch vụ gửi mail. Vui lòng dùng trợ lý hỗ trợ ở góc phải màn hình hoặc thông tin liên hệ ở chân trang để được cấp lại quyền truy cập.'
                    )
                  }
                  className="inline-flex min-h-11 items-center rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Quên mật khẩu?
                </button>
              )}
            </div>

            {/* Submit Button — CTA chính duy nhất của màn hình */}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={isLoading}
              loadingLabel="Đang xác thực..."
              trailingIcon={<Icon name="arrow_forward" size={16} />}
            >
              Đăng Nhập
            </Button>

            {/* Divider */}
            {/* D7 — Google OAuth tam gac: xem `ENABLE_GOOGLE_OAUTH` trong `frontend/lib/authFlags.ts` */}
            {ENABLE_GOOGLE_OAUTH && (
              <>
              <div className="relative flex items-center justify-center py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-line-subtle"></div>
                </div>
                <span className="relative bg-surface px-3 text-xs text-fg-subtle uppercase">
                  Hoặc tiếp tục với
                </span>
              </div>

              {/* Google SSO Button — hành động phụ */}
              <Button
                type="button"
                variant="secondary"
                size="lg"
                fullWidth
                onClick={handleGoogleAuth}
                loading={isGoogleLoading}
                leadingIcon={
                  <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                }
              >
                Đăng nhập với Google
              </Button>
              </>
            )}
          </form>

          {/* Switch to Register */}
          <div className="mt-6 border-t border-line-subtle pt-6 text-center">
            <p className="text-sm text-fg-muted">
              Chưa có tài khoản Laytr1x?{' '}
              <Link
                to={buildAuthSwitchHref('/auth/register', searchParams.get('redirectTo'))}
                className="ml-1 -my-3 inline-flex min-h-11 items-center gap-0.5 font-semibold text-primary underline-offset-4 hover:underline"
              >
                <span>Đăng Ký</span>
                <Icon name="arrow_forward" size={16} />
              </Link>
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
};
