import { mount } from './mount';
import { SignInPage } from './SignInPage';

// Websites can reach this page (Chrome redirects them to it), so never ask for a password in a frame.
if (window.top === window) mount(<SignInPage />);
