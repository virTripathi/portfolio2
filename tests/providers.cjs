// Preloaded only by the isolated API child. It cannot send real email or GitHub requests.
global.fetch = async (url, options) => {
  if (url === 'https://api.resend.com/emails' && options.method === 'POST') {
    return Response.json({ id: 'local-test' });
  }
  if (url.startsWith('https://api.github.com/users/')) {
    return url.includes('/repos?')
      ? Response.json([{ stargazers_count: 17, language: 'TypeScript' }])
      : Response.json({
          public_repos: 1,
          followers: 3,
          following: 4,
          html_url: 'https://github.com/example',
        });
  }
  throw new Error('Unexpected external request');
};
