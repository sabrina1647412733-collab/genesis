import {defineConfig} from 'vite';
export default defineConfig({
 server:{
  proxy:{'/api':'http://127.0.0.1:18000'},
  // Editors and agents write files through short-lived ".<name>.tmpdir" staging folders.
  // Watching those can throw EBUSY on Windows and take the dev server down.
  watch:{ignored:['**/*.tmpdir/**','**/*.tmp','**/.~*']}
 }
});
