import { NgModule } from '@angular/core';
import { RouterModule, Routes, Router, NavigationEnd, ActivatedRoute } from '@angular/router';
import { HomeComponent } from './components/home/home.component';
import { NotFoundComponent } from './components/general/not-found/not-found.component';
import { filter, map, mergeMap, switchMap } from 'rxjs/operators';
import { EMPTY } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { SeoService } from './services/general/seo.service';
// import { MsalGuard } from '@azure/msal-angular';

const routes: Routes = [
  // `title` and `description` are translation keys (assets/i18n/*.json), resolved below.
  {
    path: '', component: HomeComponent, pathMatch: 'full', data: {
      title: 'Seo.Home.Title',
      description: 'Seo.Home.Description'
    }
  },
  {
    path: 'privacy-policy',
    loadComponent: () => import('./components/general/legal/privacy-policy/privacy-policy.component').then(m => m.PrivacyPolicyComponent),
    data: {
      title: 'Seo.Privacy.Title',
      description: 'Seo.Privacy.Description'
    }
  },
  {
    path: 'terms',
    loadComponent: () => import('./components/general/legal/terms/terms.component').then(m => m.TermsComponent),
    data: {
      title: 'Seo.Terms.Title',
      description: 'Seo.Terms.Description'
    }
  },
  {
    path: 'cookie-policy',
    loadComponent: () => import('./components/general/legal/cookie-policy/cookie-policy.component').then(m => m.CookiePolicyComponent),
    data: {
      title: 'Seo.Cookie.Title',
      description: 'Seo.Cookie.Description'
    }
  },
  {
    path: 'disclaimer',
    loadComponent: () => import('./components/general/legal/disclaimer/disclaimer.component').then(m => m.DisclaimerComponent),
    data: {
      title: 'Seo.Disclaimer.Title',
      description: 'Seo.Disclaimer.Description'
    }
  },
  {
    path: 'robots',
    loadComponent: () => import('./components/general/robots/robots.component').then(m => m.RobotsComponent),
    data: {
      title: 'Seo.Robots.Title',
      description: 'Seo.Robots.Description'
    }
  },
  { path: 'robots.txt', redirectTo: 'robots', pathMatch: 'full' },
  {
    path: 'sitemap',
    loadComponent: () => import('./components/general/sitemap/sitemap.component').then(m => m.SitemapComponent),
    data: {
      title: 'Seo.Sitemap.Title',
      description: 'Seo.Sitemap.Description'
    }
  },
  { path: 'sitemap.xml', redirectTo: 'sitemap', pathMatch: 'full' },
  {
    path: 'resume',
    loadComponent: () => import('./components/general/resume/resume.component').then(m => m.ResumeComponent),
    data: {
      title: 'Seo.Resume.Title',
      description: 'Seo.Resume.Description'
    }
  },
  { path: '404', component: NotFoundComponent, data: { title: 'Seo.NotFound.Title', description: 'Seo.NotFound.Description' } },
  { path: '**', redirectTo: '/404', pathMatch: 'full' }
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, {
      /*
        The primary navigation points at `/` with a fragment (`/#about`), so the router — not the
        components — owns scrolling to a section. This is what makes those links work from any
        route: landing on `/resume` and clicking "About" navigates home and then scrolls, where the
        old `href="#about"` markup simply changed the hash of a page that had no such element.

        `scrollOffset` clears the fixed toolbar; without it a section title lands underneath it.
      */
      anchorScrolling: 'enabled',
      scrollPositionRestoration: 'enabled',
      scrollOffset: [0, 80],
    }),
  ],
  exports: [RouterModule]
})
export class AppRoutingModule {
  constructor(router: Router, activatedRoute: ActivatedRoute, seo: SeoService, translate: TranslateService) {
    router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map(() => activatedRoute),
      map(route => {
        while (route.firstChild) route = route.firstChild;
        return route;
      }),
      filter(route => route.outlet === 'primary'),
      mergeMap(route => route.data),
      // Route data holds translation keys. `stream` re-emits when the language switches or its
      // strings finish loading, so the title and description always match the visible language.
      switchMap(data => {
        const titleKey = data?.['title'] as string | undefined;
        const descriptionKey = data?.['description'] as string | undefined;
        if (!titleKey || !descriptionKey) return EMPTY;
        return translate.stream([titleKey, descriptionKey]).pipe(
          map((t: Record<string, string>) => ({ title: t[titleKey], description: t[descriptionKey] })),
        );
      })
    ).subscribe(({ title, description }) => {
      seo.update({
        title,
        description,
        canonicalUrl: 'https://portfolio.keshavsingh.in' + router.url
      });
    });
  }
}
