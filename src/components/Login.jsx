import { useState } from 'react';

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();

    if (!email || !password) {
      setMessage('Please enter your email and password.');
      return;
    }

    setMessage('');
    onLogin(email);
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-block">
          <p className="eyebrow">AI Powered Women's Safety Platform</p>
          <h1>SHEIELD</h1>
          <p className="subtitle">Secure sign in to your safety dashboard.</p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          <div className="form-row">
            <label className="checkbox-row">
              <input type="checkbox" />
              <span>Remember me</span>
            </label>
            <a href="#">Forgot password?</a>
          </div>

          {message && (
            <p className={`feedback ${message.includes('Please') ? 'error' : 'success'}`}>
              {message}
            </p>
          )}

          <button type="submit">Sign In</button>
        </form>

        <p className="helper-text">
          New here? <a href="#">Create an account</a>
        </p>
      </div>
    </div>
  );
}
