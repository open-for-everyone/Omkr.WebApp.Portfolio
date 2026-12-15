import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';

/**
 * The 404 page.
 *
 * The previous implementation mutated global state in `ngOnInit` and never undid it:
 *
 * ```ts
 * renderer2.setStyle(document.body, 'background-color', '#0a192f');
 * renderer2.setStyle(document.body, 'overflow', 'hidden');
 * ```
 *
 * With no `ngOnDestroy`, both survived navigation. Hitting a bad URL and then clicking "Home" left
 * the entire site with scrolling disabled and a hardcoded background overriding the theme, until the
 * visitor reloaded. Styling is scoped to this component now, so there is nothing to undo.
 *
 * It also pulled a decorative GIF from `media.giphy.com` on every render — a third-party request
 * made before any cookie choice, for an effect that is now drawn in CSS.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-not-found',
  templateUrl: './not-found.component.html',
  styleUrls: ['./not-found.component.css'],
})
export class NotFoundComponent implements OnInit {
  /** The path that missed, echoed back so the visitor can see the typo. */
  attemptedPath = '';

  constructor(
    private location: Location,
    private router: Router,
  ) {}

  ngOnInit(): void {
    // The router has already rewritten the URL to /404, so the original path comes from history.
    this.attemptedPath = this.router.url;
    // The title and description come from the `404` route's data, translated by AppRoutingModule.
    // Setting them here as well raced that subscription with an untranslated English title.
  }

  goBack(): void {
    this.location.back();
  }
}
